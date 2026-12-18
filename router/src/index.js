const ALLOWED_ORIGINS = new Set([
  'https://medicinelink.netlify.app',
  'https://ml-pharmacy-1.netlify.app',
  'https://ml-pharmacy-2.netlify.app',
  'https://ml-pharmacy-3.netlify.app',
  'https://ml-checker.netlify.app',
  'https://ml-agentlens.netlify.app',
  'http://localhost:8000',
  'http://localhost:8001',
  'http://localhost:8002',
  'http://localhost:8003',
  'http://localhost:8004',
  'http://127.0.0.1:8000',
  'http://127.0.0.1:8001',
  'http://127.0.0.1:8002',
  'http://127.0.0.1:8003',
  'http://127.0.0.1:8004',
]);

const UPSTREAM = 'https://openrouter.ai/api/v1';
const RATE_LIMIT_PER_HOUR = 10;
const DAILY_CAP_REQUESTS = 500;

function hourSlot() {
  return Math.floor(Date.now() / 3_600_000);
}

function daySlot() {
  return Math.floor(Date.now() / 86_400_000);
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    // Authorization is deliberately NOT allowed: a visitor's key must never reach
    // this worker (challenge rule). Browsers fail the preflight before sending it.
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
  };
}

async function incrementKv(env, key, ttl) {
  const raw = await env.RL_KV.get(key);
  const count = raw ? parseInt(raw, 10) + 1 : 1;
  await env.RL_KV.put(key, String(count), { expirationTtl: ttl });
  return count;
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      if (!ALLOWED_ORIGINS.has(origin)) {
        return new Response('Forbidden', { status: 403 });
      }
      const asked = (request.headers.get('Access-Control-Request-Headers') || '').toLowerCase();
      if (asked.split(',').map(h => h.trim()).includes('authorization')) {
        return new Response('Visitor keys are not accepted here', { status: 403 });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (!ALLOWED_ORIGINS.has(origin)) {
      return new Response('Forbidden origin', { status: 403 });
    }

    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405, headers: corsHeaders(origin) });
    }

    // A visitor's key goes straight to their provider, never here. Refuse any
    // request that carries one, without reading, logging or forwarding it.
    if (request.headers.has('Authorization') || request.headers.has('x-api-key') || request.headers.has('api-key')) {
      return new Response(
        JSON.stringify({ error: { code: 'visitor_key_refused', message: 'This free router never accepts your own key. Your key is sent only to the AI provider you chose.' } }),
        { status: 400, headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) } }
      );
    }

    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipKey = `rate:${ip}:${hourSlot()}`;
    const dayKey = `daily:${daySlot()}`;

    const [ipCount, dayCount] = await Promise.all([
      env.RL_KV.get(ipKey).then(v => (v ? parseInt(v, 10) : 0)),
      env.RL_KV.get(dayKey).then(v => (v ? parseInt(v, 10) : 0)),
    ]);

    if (ipCount >= RATE_LIMIT_PER_HOUR) {
      return new Response(
        JSON.stringify({ error: { message: 'Rate limit exceeded. Try again later.' } }),
        { status: 429, headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) } }
      );
    }

    if (dayCount >= DAILY_CAP_REQUESTS) {
      return new Response(
        JSON.stringify({ error: { message: 'Daily capacity reached. Service resumes tomorrow.' } }),
        { status: 429, headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) } }
      );
    }

    const url = new URL(request.url);
    const upstreamUrl = UPSTREAM + url.pathname.replace(/^\/api\/v1/, '') + url.search;

    // Build upstream headers from an allow-list; nothing else from the visitor is forwarded.
    const upstreamHeaders = new Headers({ 'Content-Type': request.headers.get('Content-Type') || 'application/json' });
    upstreamHeaders.set('Authorization', `Bearer ${env.OPENROUTER_API_KEY}`);
    upstreamHeaders.set('HTTP-Referer', 'https://medicinelink.netlify.app');
    upstreamHeaders.set('X-Title', 'MedicineLink');

    const upstreamReq = new Request(upstreamUrl, {
      method: 'POST',
      headers: upstreamHeaders,
      body: await request.arrayBuffer(),
    });

    const upstreamRes = await fetch(upstreamReq);

    const responseHeaders = new Headers(upstreamRes.headers);
    for (const [k, v] of Object.entries(corsHeaders(origin))) {
      responseHeaders.set(k, v);
    }
    responseHeaders.set('X-Nsdeploy-LLM-Route', 'publisher-funded');

    ctx.waitUntil(
      Promise.all([
        incrementKv(env, ipKey, 3600),
        incrementKv(env, dayKey, 86400),
      ])
    );

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  },
};
