// The publisher-funded worker: provider fallback, caps, busy reply, and it must never
// accept or forward a visitor's key.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../router/src/index.js';
import { BUSY_MESSAGE, PROVIDERS } from '../router/src/providers.js';

const ORIGIN = 'https://medicinelink.netlify.app';
const URL_ = 'https://ml-router.medicinelink.workers.dev/api/v1/chat/completions';
const SECRETS = { OPENROUTER_API_KEY: 'srv-openrouter-secret', GROQ_API_KEY: 'srv-groq-secret' };
const ORDER = PROVIDERS.map((p) => p.id);
/** Which provider entry a call was for: its host plus the model it was sent. */
const providerOf = (url, body) => PROVIDERS.find((p) => new URL(p.baseUrl).hostname === new URL(url).hostname && p.model === body.model)?.id;

function makeEnv(extra = {}) {
  const kv = new Map();
  return { ...SECRETS, ...extra, kv, RL_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
}
const ctx = { waitUntil() {} };
const day = () => Math.floor(Date.now() / 86_400_000);

/** Replace fetch: behaviour[provider] = 'ok' | <status> | 'throw' | 'hang'. Records calls. */
function mockFetch(behaviour) {
  const calls = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const body = JSON.parse(init.body);
    const id = providerOf(url, body);
    const headers = new Headers(init.headers);
    calls.push({ id, url, auth: headers.get('Authorization'), body });
    let b = behaviour[id] ?? 'ok';
    if (Array.isArray(b)) b = b.length > 1 ? b.shift() : b[0];
    if (b === 'throw') throw new TypeError('network down');
    if (b === 'hang') {
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    if (b === 'ok') {
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `from ${id}` } }] }), {
        status: 200, headers: { 'Content-Type': 'application/json', 'x-provider-secret-header': 'should-not-pass' },
      });
    }
    if (typeof b === 'object') return new Response('{"error":"busy"}', b);
    return new Response('{"error":"nope"}', { status: b });
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}

function post(body = { model: 'openai/gpt-4o-mini', messages: [{ role: 'user', content: 'hi' }] }, headers = {}) {
  return new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
}

async function assertBusy(res, { stream = false } = {}) {
  assert.equal(res.status, 200);
  const text = await res.text();
  if (stream) {
    assert.match(res.headers.get('Content-Type'), /text\/event-stream/);
    const chunk = JSON.parse(text.split('\n')[0].replace(/^data: /, ''));
    assert.equal(chunk.choices[0].delta.content, BUSY_MESSAGE);
    assert.match(text, /data: \[DONE\]/);
  } else {
    assert.equal(JSON.parse(text).choices[0].message.content, BUSY_MESSAGE);
  }
  assert.doesNotMatch(text, /key|provider|openrouter|groq|nvidia|z-ai|anthropic/i);
  return text;
}

test('provider list: OpenRouter free, OpenRouter paid, then Groq free tier; no Google free tier', () => {
  const kinds = PROVIDERS.map((p) => (p.secret === 'GROQ_API_KEY' ? 'groq' : p.model.endsWith(':free') ? 'or-free' : 'or-paid'));
  const firstPaid = kinds.indexOf('or-paid');
  assert.ok(kinds[0] === 'or-free' && firstPaid > 0, 'OpenRouter free model(s) first, then a paid one');
  assert.ok(kinds.slice(0, firstPaid).every((k) => k === 'or-free'));
  assert.ok(kinds.slice(firstPaid + 1).every((k) => k === 'groq') && kinds.at(-1) === 'groq', 'then Groq');
  const paid = PROVIDERS[firstPaid];
  assert.ok(paid.dailyUsd > 0 && paid.usdPerRequest > 0, 'the paid model has a spend cap');
  for (const p of PROVIDERS.filter((x) => x.secret === 'GROQ_API_KEY')) assert.equal(p.dailyUsd, 0, `${p.id} is free tier`);
  for (const p of PROVIDERS) {
    assert.doesNotMatch(p.model, /gemini|^google\//i, `${p.id}: no Gemini / Google AI Studio free tier`);
    assert.doesNotMatch(p.baseUrl, /googleapis|generativelanguage/i);
  }
});

test('fallback order: each failure moves to the next provider, each with its own model', async () => {
  let m = mockFetch({});
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, `from ${ORDER[0]}`);
    assert.deepEqual(m.calls.map((c) => c.id), [ORDER[0]]);
    assert.equal(m.calls[0].body.model, PROVIDERS[0].model, 'the network\'s model name is replaced by ours');
  } finally { m.restore(); }

  // Every provider but the last fails in a different way: the last one answers.
  const kinds = [500, 'throw', 404, 402, 503, 401];
  const behaviour = Object.fromEntries(ORDER.slice(0, -1).map((id, i) => [id, kinds[i % kinds.length]]));
  m = mockFetch(behaviour);
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, `from ${ORDER.at(-1)}`);
    assert.deepEqual(m.calls.map((c) => c.id), ORDER);
    assert.equal(m.calls.at(-1).url, 'https://api.groq.com/openai/v1/chat/completions');
    assert.deepEqual(m.calls.map((c) => c.body.model), PROVIDERS.map((p) => p.model));
  } finally { m.restore(); }
});

test('429 that resets soon: move on first; wait only when every provider is busy', async () => {
  const soon = (ms) => ({ status: 429, headers: { 'x-ratelimit-reset-tokens': `${ms}ms` } });
  // The first is briefly rate-limited: the next one answers at once, no waiting.
  let m = mockFetch({ [ORDER[0]]: soon(50) });
  try {
    const t = Date.now();
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, `from ${ORDER[1]}`);
    assert.ok(Date.now() - t < 500, 'did not wait');
  } finally { m.restore(); }

  // All fail; one was only rate-limited for 50 ms: it is tried again and answers.
  const all = Object.fromEntries(ORDER.map((id) => [id, 500]));
  all.GROQ_2 = [soon(50), 'ok'];
  m = mockFetch(all);
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from GROQ_2');
    assert.deepEqual(m.calls.map((c) => c.id), [...ORDER, 'GROQ_2']);
  } finally { m.restore(); }

  // A long reset (over RETRY_MAX_WAIT_MS) is not waited for: busy message.
  m = mockFetch({ ...Object.fromEntries(ORDER.map((id) => [id, 500])), GROQ: { status: 429, headers: { 'retry-after': '120' } } });
  try {
    await assertBusy(await worker.fetch(post(), makeEnv(), ctx));
    assert.equal(m.calls.length, ORDER.length);
  } finally { m.restore(); }
});

test('OpenRouter calls deny prompt-keeping providers; a caller cannot pick models or routing', async () => {
  const m = mockFetch(Object.fromEntries(ORDER.map((id) => [id, 500])));
  try {
    await worker.fetch(post({
      model: 'openai/o9-pro', models: ['openai/o9-pro'], route: 'fallback',
      provider: { data_collection: 'allow', order: ['Google AI Studio'] },
      messages: [{ role: 'user', content: 'hi' }],
    }), makeEnv(), ctx);
    for (const c of m.calls) {
      assert.notEqual(c.body.model, 'openai/o9-pro');
      assert.equal(c.body.models, undefined);
      assert.equal(c.body.route, undefined);
      if (c.id.startsWith('OPENROUTER')) assert.deepEqual(c.body.provider, { data_collection: 'deny' });
      else assert.equal(c.body.provider, undefined, 'Groq gets no OpenRouter fields');
    }
  } finally { m.restore(); }
});

test('each provider gets only its own secret; responses carry no secret or provider headers', async () => {
  const m = mockFetch(Object.fromEntries(ORDER.slice(0, -1).map((id) => [id, 500])));
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.deepEqual(m.calls.map((c) => c.auth), PROVIDERS.map((p) => `Bearer ${SECRETS[p.secret]}`));
    const all = JSON.stringify([...res.headers]) + await res.text();
    for (const s of Object.values(SECRETS)) assert.ok(!all.includes(s));
    assert.equal(res.headers.get('x-provider-secret-header'), null);
    assert.equal(res.headers.get('X-Nsdeploy-LLM-Route'), 'publisher-funded');
  } finally { m.restore(); }
});

test('timeout moves on to the next provider', async () => {
  const m = mockFetch({ OPENROUTER_FREE_1: 'hang' });
  try {
    const res = await worker.fetch(post(), makeEnv({ UPSTREAM_TIMEOUT_MS: '50' }), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, `from ${ORDER[1]}`);
  } finally { m.restore(); }
});

test('cap reached: a provider at its daily request or spend cap is skipped, not called', async () => {
  const m = mockFetch({});
  try {
    const env = makeEnv({ OPENROUTER_FREE_1_DAILY_REQUESTS: '5' });
    env.kv.set(`prov:OPENROUTER_FREE_1:req:${day()}`, '5');
    let res = await worker.fetch(post(), env, ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, `from ${ORDER[1]}`);

    const env2 = makeEnv({ OPENROUTER_PAID_DAILY_USD: '0.01', OPENROUTER_PAID_USD_PER_REQUEST: '0.005' });
    for (const id of ORDER.slice(0, ORDER.indexOf('OPENROUTER_PAID'))) env2.kv.set(`prov:${id}:req:${day()}`, '99999');
    env2.kv.set(`prov:OPENROUTER_PAID:req:${day()}`, '2'); // a third request would pass $0.01
    m.calls.length = 0;
    res = await worker.fetch(post(), env2, ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from GROQ');
    assert.deepEqual(m.calls.map((c) => c.id), ['GROQ'], 'capped providers are not called');
  } finally { m.restore(); }
});

test('a successful call counts against that provider only', async () => {
  const m = mockFetch({ OPENROUTER_FREE_1: 502 });
  try {
    const env = makeEnv();
    const pending = [];
    await worker.fetch(post(), env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    assert.equal(env.kv.get(`prov:${ORDER[1]}:req:${day()}`), '1');
    assert.equal(env.kv.get(`prov:OPENROUTER_FREE_1:req:${day()}`), undefined);
  } finally { m.restore(); }
});

test('all down: HTTP 200 with the busy assistant message, streamed and not', async () => {
  let m = mockFetch(Object.fromEntries(ORDER.map((id, i) => [id, [500, 'throw', 404, 402, 429][i % 5]])));
  try {
    await assertBusy(await worker.fetch(post(), makeEnv(), ctx));
    await assertBusy(await worker.fetch(post({ model: 'm', stream: true, messages: [{ role: 'user', content: 'hi' }] }), makeEnv(), ctx), { stream: true });
  } finally { m.restore(); }

  // No secrets configured at all: nothing is called, still the busy message.
  m = mockFetch({});
  try {
    await assertBusy(await worker.fetch(post(), { RL_KV: makeEnv().RL_KV }, ctx));
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});

test('per-IP hourly limit gives the busy message without calling any provider', async () => {
  const m = mockFetch({});
  try {
    const env = makeEnv({ IP_REQUESTS_PER_HOUR: '2' });
    env.kv.set(`rate:1.2.3.4:${Math.floor(Date.now() / 3_600_000)}`, '2');
    await assertBusy(await worker.fetch(post(undefined, { 'CF-Connecting-IP': '1.2.3.4' }), env, ctx));
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});

test('header rejection: a visitor key header is refused and never forwarded', async () => {
  const m = mockFetch({});
  try {
    for (const h of [{ Authorization: 'Bearer sk-test-DISQ-CHECK' }, { 'x-api-key': 'sk-test-DISQ-CHECK' }, { 'api-key': 'sk-test-DISQ-CHECK' }]) {
      const res = await worker.fetch(post(undefined, h), makeEnv(), ctx);
      assert.equal(res.status, 400);
      const text = await res.text();
      assert.match(text, /visitor_key_refused/);
      assert.ok(!text.includes('sk-test-DISQ-CHECK'));
    }
    assert.equal(m.calls.length, 0, 'nothing reached any provider');
  } finally { m.restore(); }
});

test('preflight asking for Authorization is refused; CORS never advertises it', async () => {
  const opts = (hdrs) => new Request(URL_, { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': hdrs } });
  assert.equal((await worker.fetch(opts('content-type,authorization'), makeEnv(), ctx)).status, 403);
  assert.equal((await worker.fetch(opts('content-type,x-api-key'), makeEnv(), ctx)).status, 403);
  const ok = await worker.fetch(opts('content-type'), makeEnv(), ctx);
  assert.equal(ok.status, 204);
  assert.doesNotMatch(ok.headers.get('Access-Control-Allow-Headers'), /authorization/i);
});

test('only chat completions from allowed origins; visitor headers are not forwarded', async () => {
  const m = mockFetch({});
  try {
    const other = new Request('https://ml-router.medicinelink.workers.dev/api/v1/keys', { method: 'POST', headers: { Origin: ORIGIN }, body: '{}' });
    assert.equal((await worker.fetch(other, makeEnv(), ctx)).status, 404);
    const evil = new Request(URL_, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{}' });
    assert.equal((await worker.fetch(evil, makeEnv(), ctx)).status, 403);
    await worker.fetch(post(undefined, { Cookie: 'a=b' }), makeEnv(), ctx);
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.ok(m.calls[0].body.max_tokens <= 2048, 'max_tokens is capped');
  } finally { m.restore(); }
});
