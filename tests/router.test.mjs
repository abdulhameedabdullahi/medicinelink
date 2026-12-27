// The publisher-funded worker: provider fallback, caps, busy reply, and it must never
// accept or forward a visitor's key.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../router/src/index.js';
import { BUSY_MESSAGE } from '../router/src/providers.js';

const ORIGIN = 'https://medicinelink.netlify.app';
const URL_ = 'https://ml-router.medicinelink.workers.dev/api/v1/chat/completions';
const SECRETS = { OPENROUTER_API_KEY: 'srv-openrouter-secret', OTARI_API_KEY: 'srv-otari-secret', GROQ_API_KEY: 'srv-groq-secret' };
const HOST = { 'openrouter.ai': 'OPENROUTER', 'api.otari.ai': 'OTARI', 'api.groq.com': 'GROQ' };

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
    const id = HOST[new URL(url).hostname];
    const headers = new Headers(init.headers);
    calls.push({ id, url, auth: headers.get('Authorization'), body: JSON.parse(init.body) });
    const b = behaviour[id] ?? 'ok';
    if (b === 'throw') throw new TypeError('network down');
    if (b === 'hang') {
      return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    }
    if (b === 'ok') {
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `from ${id}` } }] }), {
        status: 200, headers: { 'Content-Type': 'application/json', 'x-provider-secret-header': 'should-not-pass' },
      });
    }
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
  assert.doesNotMatch(text, /key|provider|openrouter|otari|groq/i);
  return text;
}

test('fallback order: OpenRouter first, then Otari, then Groq', async () => {
  let m = mockFetch({});
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from OPENROUTER');
    assert.deepEqual(m.calls.map((c) => c.id), ['OPENROUTER']);
    assert.equal(m.calls[0].body.model, 'openai/gpt-4o-mini', 'OpenRouter keeps the network model');
  } finally { m.restore(); }

  m = mockFetch({ OPENROUTER: 503 });
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from OTARI');
    assert.deepEqual(m.calls.map((c) => c.id), ['OPENROUTER', 'OTARI']);
    assert.equal(m.calls[1].body.model, 'alibaba/qwen3.8-flash', 'Otari gets its own model');
  } finally { m.restore(); }

  m = mockFetch({ OPENROUTER: 'throw', OTARI: 429 });
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from GROQ');
    assert.deepEqual(m.calls.map((c) => c.id), ['OPENROUTER', 'OTARI', 'GROQ']);
    assert.equal(m.calls[2].body.model, 'openai/gpt-oss-120b');
  } finally { m.restore(); }
});

test('each provider gets only its own secret; responses carry no secret or provider headers', async () => {
  const m = mockFetch({ OPENROUTER: 500, OTARI: 401 });
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.deepEqual(m.calls.map((c) => c.auth), ['Bearer srv-openrouter-secret', 'Bearer srv-otari-secret', 'Bearer srv-groq-secret']);
    const all = JSON.stringify([...res.headers]) + await res.text();
    for (const s of Object.values(SECRETS)) assert.ok(!all.includes(s));
    assert.equal(res.headers.get('x-provider-secret-header'), null);
    assert.equal(res.headers.get('X-Nsdeploy-LLM-Route'), 'publisher-funded');
  } finally { m.restore(); }
});

test('timeout moves on to the next provider', async () => {
  const m = mockFetch({ OPENROUTER: 'hang' });
  try {
    const res = await worker.fetch(post(), makeEnv({ UPSTREAM_TIMEOUT_MS: '50' }), ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from OTARI');
  } finally { m.restore(); }
});

test('cap reached: a provider at its daily request or spend cap is skipped, not called', async () => {
  const m = mockFetch({});
  try {
    const env = makeEnv({ OPENROUTER_DAILY_REQUESTS: '5' });
    env.kv.set(`prov:OPENROUTER:req:${day()}`, '5');
    let res = await worker.fetch(post(), env, ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from OTARI');

    const env2 = makeEnv({ OTARI_DAILY_USD: '0.01', OTARI_USD_PER_REQUEST: '0.005' });
    env2.kv.set(`prov:OPENROUTER:req:${day()}`, '99999');
    env2.kv.set(`prov:OTARI:req:${day()}`, '2'); // a third request would pass $0.01
    res = await worker.fetch(post(), env2, ctx);
    assert.equal(JSON.parse(await res.text()).choices[0].message.content, 'from GROQ');
    assert.deepEqual(m.calls.map((c) => c.id), ['OTARI', 'GROQ']);
  } finally { m.restore(); }
});

test('a successful call counts against that provider only', async () => {
  const m = mockFetch({ OPENROUTER: 502 });
  try {
    const env = makeEnv();
    const pending = [];
    await worker.fetch(post(), env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    assert.equal(env.kv.get(`prov:OTARI:req:${day()}`), '1');
    assert.equal(env.kv.get(`prov:OPENROUTER:req:${day()}`), undefined);
  } finally { m.restore(); }
});

test('all down: HTTP 200 with the busy assistant message, streamed and not', async () => {
  let m = mockFetch({ OPENROUTER: 500, OTARI: 'throw', GROQ: 429 });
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
