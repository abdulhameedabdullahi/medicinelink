// MedicineLink publisher-funded model route (Cloudflare Worker).
//
// The sites' manifests name this worker as llm_router.base_url with publisher_funded:
// true, so visitors never need a key. It forwards POST /api/v1/chat/completions to the
// first provider that is available, in order (src/providers.js): Groq free tier, then
// Cloudflare Workers AI (the AI binding), then OpenRouter free, then paid OpenRouter only
// while that account has credit.
//
// - Each provider's key is its own worker secret (wrangler secret put …). A provider
//   whose secret is not set is skipped. No key is ever in this file, a log or a response.
// - A provider is skipped for the rest of the day once its daily request cap or its
//   estimated daily spend cap is reached. Any network error, timeout or non-2xx answer
//   moves on to the next provider.
// - When none is available (or this visitor's hourly limit is reached), the visitor gets
//   HTTP 200 with an ordinary assistant message: BUSY_MESSAGE. The daily limits
//   (src/limits.js: per visitor, and a reserve kept for visitors new today) answer the
//   same way, with their own plain message. IP addresses are only ever stored hashed.
// - A visitor's own key never reaches this worker: requests carrying Authorization,
//   x-api-key or api-key are refused unread, and CORS never allows those headers.

import { BUSY_MESSAGE, PROVIDERS } from './providers.js';
import { callWorkersAi } from './workers-ai.js';
import { handleHolds, isHoldPath } from './holds.js';
import { PHARMACIES } from './pharmacies.gen.js';
import { checkDailyLimits, freeAllowance, hashIp, LIMIT_MESSAGES, recordRequest } from './limits.js';
import { makeCounters, safeCounters } from './counters.js';

// MedicineLink's own sites: the patient app, the checker, AgentLens, and the four
// pharmacy hosting sites (pharmacies.gen.js), live and local.
const ALLOWED_ORIGINS = new Set([
  'https://medicinelink.netlify.app',
  'https://ml-checker.netlify.app',
  'https://ml-agentlens.netlify.app',
  'http://localhost:8000',
  'http://localhost:8004',
  'http://127.0.0.1:8000',
  'http://127.0.0.1:8004',
  ...Object.values(PHARMACIES).flatMap((p) => p.origins),
]);

const DEFAULTS = {
  IP_REQUESTS_PER_HOUR: 150, // one search is ~20 model calls across the network
  UPSTREAM_TIMEOUT_MS: 25000, // until the provider starts answering
  MAX_BODY_BYTES: 256 * 1024,
  MAX_TOKENS: 1024, // the runtime sends none; every answer here is short
  RETRY_MAX_WAIT_MS: 15000, // a 429 that resets sooner than this is waited out, not skipped
  RETRIES_ON_429: 5,
};

/** How long a 429 asks us to wait, in ms, or null when it does not say. */
function retryAfterMs(res) {
  const ra = res.headers.get('retry-after');
  if (ra && /^\d+(\.\d+)?$/.test(ra.trim())) return Math.ceil(Number(ra) * 1000) + 250;
  // Groq also says when its token window resets, e.g. "577ms", "7.66s", "1m2.5s".
  const reset = res.headers.get('x-ratelimit-reset-tokens');
  const m = reset && reset.match(/^(?:(\d+)m)?(?:([\d.]+)s)?(?:([\d.]+)ms)?$/);
  if (m && (m[1] || m[2] || m[3])) return Math.ceil((Number(m[1] || 0) * 60 + Number(m[2] || 0)) * 1000 + Number(m[3] || 0)) + 250;
  return null;
}

const REFUSED_HEADERS = ['authorization', 'x-api-key', 'api-key'];
const RETURNED_HEADERS = ['content-type', 'cache-control'];

function num(env, name, fallback) {
  const v = Number(env?.[name]);
  return Number.isFinite(v) && String(env?.[name]).trim() !== '' ? v : fallback;
}

function daySlot(now) { return Math.floor(now / 86_400_000); }
function hourSlot(now) { return Math.floor(now / 3_600_000); }

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    // Authorization is deliberately NOT allowed: a visitor's key must never reach
    // this worker (challenge rule). Browsers fail the preflight before sending it.
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/** The provider list with this deployment's variables applied. */
function providerConfig(env) {
  return PROVIDERS.map((p) => ({
    ...p,
    model: env?.[`${p.id}_MODEL`] || p.model,
    dailyRequests: num(env, `${p.id}_DAILY_REQUESTS`, p.dailyRequests),
    dailyUsd: num(env, `${p.id}_DAILY_USD`, p.dailyUsd),
    usdPerRequest: num(env, `${p.id}_USD_PER_REQUEST`, p.usdPerRequest),
  }));
}

/** Why a provider cannot take a request today, or null when it can. */
async function unavailableReason(env, counters, p, day) {
  if (p.kind === 'workers-ai' ? !env?.[p.binding]?.run : !env?.[p.secret]) return 'no-secret';
  const used = await counters.get(`prov:${p.id}:req:${day}`);
  if (used >= p.dailyRequests) return 'request-cap';
  if (p.usdPerRequest > 0 && (used + 1) * p.usdPerRequest > p.dailyUsd) return 'spend-cap';
  if (p.needsCredit && !(await hasCredit(env, p))) return 'no-credit';
  return null;
}

/** Whether a paid provider's account has credit left. Asked at most once an hour. */
async function hasCredit(env, p) {
  const key = `credit:${p.id}`;
  const cached = await env.RL_KV.get(key);
  if (cached === 'yes' || cached === 'no') return cached === 'yes';
  let yes = false;
  try {
    const res = await fetch(`${p.baseUrl}/credits`, { headers: { Authorization: `Bearer ${env[p.secret]}` } });
    const d = res.ok ? (await res.json())?.data : null;
    yes = Number(d?.total_credits) - Number(d?.total_usage) > 0.01;
  } catch { /* unknown: treat as none for now */ }
  await env.RL_KV.put(key, yes ? 'yes' : 'no', { expirationTtl: 3600 });
  return yes;
}

/** An ordinary assistant reply with BUSY_MESSAGE (or another plain message), streamed or not. */
function busyResponse(origin, stream, reason, message = BUSY_MESSAGE) {
  const base = { id: 'ml-busy', created: Math.floor(Date.now() / 1000), model: 'medicinelink' };
  const headers = { ...corsHeaders(origin), 'X-Nsdeploy-LLM-Route': 'publisher-funded', 'X-ML-Busy': reason };
  if (stream) {
    const chunk = { ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: message }, finish_reason: 'stop' }] };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {
      status: 200, headers: { ...headers, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' },
    });
  }
  const body = { ...base, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: message }, finish_reason: 'stop' }] };
  return new Response(JSON.stringify(body), { status: 200, headers: { ...headers, 'Content-Type': 'application/json' } });
}

/** POST one request body to one provider; resolves once the provider starts answering. */
async function callProvider(env, p, payload, timeoutMs) {
  if (p.kind === 'workers-ai') return callWorkersAi(env, p, payload, timeoutMs);
  // The model and OpenRouter routing are ours: a caller cannot pick a model, a fallback
  // list or a provider that keeps prompts.
  const { models, provider, route, ...rest } = payload;
  const body = { ...rest, ...(p.extraBody || {}), model: p.model };
  const headers = new Headers({ 'Content-Type': 'application/json', Authorization: `Bearer ${env[p.secret]}` });
  for (const [k, v] of Object.entries(p.extraHeaders || {})) headers.set(k, v);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(`${p.baseUrl}/chat/completions`, {
      method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal,
    });
  } finally {
    clearTimeout(timer); // the timeout covers waiting for the answer to start, not the stream
  }
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';

    // Hold requests (patient → pharmacy). Their own CORS and origin rules: holds.js.
    if (isHoldPath(new URL(request.url).pathname)) {
      if (REFUSED_HEADERS.some((h) => request.headers.has(h))) {
        return new Response('Keys are not accepted here', { status: 400 });
      }
      return handleHolds(request, env);
    }

    if (request.method === 'OPTIONS') {
      if (!ALLOWED_ORIGINS.has(origin)) return new Response('Forbidden', { status: 403 });
      const asked = (request.headers.get('Access-Control-Request-Headers') || '').toLowerCase()
        .split(',').map((h) => h.trim());
      if (asked.some((h) => REFUSED_HEADERS.includes(h))) {
        return new Response('Visitor keys are not accepted here', { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (!ALLOWED_ORIGINS.has(origin)) return new Response('Forbidden origin', { status: 403 });
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders(origin) });
    }

    // A visitor's key goes straight to their provider, never here. Refuse any request
    // that carries one, without reading, logging or forwarding it.
    if (REFUSED_HEADERS.some((h) => request.headers.has(h))) {
      return new Response(
        JSON.stringify({ error: { code: 'visitor_key_refused', message: 'This route does not take keys.' } }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) } },
      );
    }

    const url = new URL(request.url);
    if (!/^\/api\/v1\/chat\/completions\/?$/.test(url.pathname)) {
      return new Response('Not found', { status: 404, headers: corsHeaders(origin) });
    }

    const raw = await request.text();
    if (raw.length > num(env, 'MAX_BODY_BYTES', DEFAULTS.MAX_BODY_BYTES)) {
      return new Response('Request too large', { status: 413, headers: corsHeaders(origin) });
    }
    let payload;
    try { payload = JSON.parse(raw); } catch { payload = null; }
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.messages)) {
      return new Response('Bad request', { status: 400, headers: corsHeaders(origin) });
    }
    const stream = payload.stream === true;
    const maxTokens = num(env, 'MAX_TOKENS', DEFAULTS.MAX_TOKENS);
    if (!(payload.max_tokens > 0) || payload.max_tokens > maxTokens) payload.max_tokens = maxTokens;

    const now = Date.now();
    const day = daySlot(now);
    const ipHash = await hashIp(request.headers.get('CF-Connecting-IP'), env, day);
    const counters = safeCounters(makeCounters(env, now));
    const ipKey = `rate:${ipHash}:${hourSlot(now)}`;
    if ((await counters.get(ipKey)) >= num(env, 'IP_REQUESTS_PER_HOUR', DEFAULTS.IP_REQUESTS_PER_HOUR)) {
      return busyResponse(origin, stream, 'ip-limit');
    }
    const providers = providerConfig(env);
    const daily = await checkDailyLimits(env, counters, { ipHash, day, allowance: freeAllowance(env, providers) });
    if (!daily.ok) return busyResponse(origin, stream, daily.reason, LIMIT_MESSAGES[daily.reason]);
    await Promise.all([recordRequest(counters, { ipHash, day, reserve: daily.reserve }), counters.add(ipKey, 1, 3600)]);
    const waitUntil = (p) => (ctx?.waitUntil ? ctx.waitUntil(p) : p);

    const timeoutMs = num(env, 'UPSTREAM_TIMEOUT_MS', DEFAULTS.UPSTREAM_TIMEOUT_MS);
    const maxWaitMs = num(env, 'RETRY_MAX_WAIT_MS', DEFAULTS.RETRY_MAX_WAIT_MS);
    const maxRetries = num(env, 'RETRIES_ON_429', DEFAULTS.RETRIES_ON_429);
    // One attempt at one provider: the answer to pass on, or null to move on. A 429 that
    // says it resets soon (Groq's free tier: 8,000 tokens a minute) is kept for later.
    const waiting = []; // { p, at }
    const attempt = async (p) => {
      let res;
      try {
        res = await callProvider(env, p, payload, timeoutMs);
      } catch (err) {
        console.log(`provider ${p.id} failed: ${err?.name === 'AbortError' ? 'timeout' : 'network error'}`);
        return null;
      }
      if (res.ok) return res;
      const wait = res.status === 429 ? retryAfterMs(res) : null;
      if (wait !== null && wait <= maxWaitMs) waiting.push({ p, at: Date.now() + wait });
      console.log(`provider ${p.id} answered HTTP ${res.status}${wait !== null && wait <= maxWaitMs ? `; free again in ${wait} ms` : ''}`);
      try { await res.body?.cancel(); } catch { /* already closed */ }
      return null;
    };
    const answer = (p, res) => {
      waitUntil(counters.add(`prov:${p.id}:req:${day}`, 1, 2 * 86400));
      const headers = new Headers(corsHeaders(origin));
      for (const h of RETURNED_HEADERS) if (res.headers.get(h)) headers.set(h, res.headers.get(h));
      headers.set('X-Nsdeploy-LLM-Route', 'publisher-funded');
      return new Response(res.body, { status: 200, headers });
    };

    // First pass: each provider in order, moving on at once from any failure.
    for (const p of providers) {
      if (await unavailableReason(env, counters, p, day)) continue;
      const res = await attempt(p);
      if (res) return answer(p, res);
    }
    // All failed. If some were only rate-limited for a moment, wait for the one free
    // soonest and try it again (with jitter, so parallel calls spread out).
    for (let round = 0; round < maxRetries && waiting.length; round++) {
      waiting.sort((a, b) => a.at - b.at);
      const { p, at } = waiting.shift();
      await new Promise((r) => setTimeout(r, Math.max(0, at - Date.now()) + Math.floor(Math.random() * 1000)));
      const res = await attempt(p);
      if (res) return answer(p, res);
    }
    return busyResponse(origin, stream, 'all-unavailable');
  },
};
