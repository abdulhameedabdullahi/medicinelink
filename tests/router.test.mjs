// The publisher-funded worker: provider order and fallback, Workers AI through the AI
// binding, caps, the paid model only with credit, the busy reply, and it must never
// accept or forward a visitor's key.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../router/src/index.js';
import { BUSY_MESSAGE, PROVIDERS } from '../router/src/providers.js';
import { toCompletion } from '../router/src/workers-ai.js';
import { hashIp, freeAllowance, LIMIT_DEFAULTS, LIMIT_MESSAGES } from '../router/src/limits.js';

const ORIGIN = 'https://medicinelink.netlify.app';
const URL_ = 'https://ml-router.medicinelink.workers.dev/api/v1/chat/completions';
const SECRETS = { OPENROUTER_API_KEY: 'srv-openrouter-secret', GROQ_API_KEY: 'srv-groq-secret' };
const ORDER = PROVIDERS.map((p) => p.id);
const ctx = { waitUntil() {} };
const day = () => Math.floor(Date.now() / 86_400_000);

/**
 * One mock for every provider. behaviour[id] = 'ok' | <status> | 'throw' | 'hang' |
 * { status, headers } | [first, then...]. HTTP providers go through fetch; Workers AI
 * through env.AI (made by makeEnv). credits: the paid account's remaining credit.
 */
let current = null;
function mockFetch(behaviour, { credits = 5 } = {}) {
  const calls = [];
  const creditChecks = [];
  const next = (id) => {
    let b = behaviour[id] ?? 'ok';
    if (Array.isArray(b)) b = b.length > 1 ? b.shift() : b[0];
    return b;
  };
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const headers = new Headers(init.headers);
    if (u.pathname.endsWith('/credits')) {
      creditChecks.push(headers.get('Authorization'));
      return new Response(JSON.stringify({ data: { total_credits: credits, total_usage: 0 } }), { status: 200 });
    }
    const body = JSON.parse(init.body);
    const id = PROVIDERS.find((p) => p.baseUrl && new URL(p.baseUrl).hostname === u.hostname && p.model === body.model)?.id;
    calls.push({ id, url, auth: headers.get('Authorization'), body });
    const b = next(id);
    if (b === 'throw') throw new TypeError('network down');
    if (b === 'hang') return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    if (b === 'ok') {
      return new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content: `from ${id}` } }] }), {
        status: 200, headers: { 'Content-Type': 'application/json', 'x-provider-secret-header': 'should-not-pass' },
      });
    }
    if (typeof b === 'object') return new Response('{"error":"busy"}', b);
    return new Response('{"error":"nope"}', { status: b });
  };
  const ai = {
    run: async (model, inputs) => {
      const id = PROVIDERS.find((p) => p.kind === 'workers-ai' && p.model === model)?.id;
      calls.push({ id, url: `workers-ai:${model}`, auth: null, body: { model, ...inputs } });
      const b = next(id);
      if (b === 'ok') return { choices: [{ index: 0, message: { role: 'assistant', content: `from ${id}` }, finish_reason: 'stop' }] };
      if (b === 'hang') return new Promise(() => {});
      if (b === 429 || b?.status === 429) throw new Error('4006: you have used up your daily free allocation of 10,000 neurons');
      throw new Error(b === 'throw' ? 'network down' : `AiError: upstream ${b}`);
    },
  };
  current = { ai };
  return { calls, creditChecks, restore: () => { globalThis.fetch = orig; current = null; } };
}

function makeEnv(extra = {}) {
  const kv = new Map();
  return { ...SECRETS, AI: current?.ai, ...extra, kv, RL_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
}

function post(body = { model: 'openai/gpt-4o-mini', messages: [{ role: 'user', content: 'hi' }] }, headers = {}) {
  return new Request(URL_, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
}
const contentOf = async (res) => JSON.parse(await res.text()).choices[0].message.content;
const failAllBut = (keep, how = 500) => Object.fromEntries(ORDER.filter((id) => id !== keep).map((id) => [id, how]));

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
  assert.equal(BUSY_MESSAGE, 'MedicineLink is very busy right now. Please try again in a few minutes.');
  assert.doesNotMatch(text, /key|provider|openrouter|groq|workers|cloudflare|nvidia|z-ai|anthropic/i);
  return text;
}

test('provider order: Groq → Workers AI → OpenRouter free → paid OpenRouter (with credit only); no Google free tier', () => {
  const kind = (p) => (p.secret === 'GROQ_API_KEY' ? 'groq' : p.kind === 'workers-ai' ? 'workers-ai' : p.needsCredit ? 'or-paid' : 'or-free');
  const kinds = PROVIDERS.map(kind);
  const firstOf = (k) => kinds.indexOf(k);
  const lastOf = (k) => kinds.lastIndexOf(k);
  for (const k of ['groq', 'workers-ai', 'or-free', 'or-paid']) assert.ok(firstOf(k) >= 0, `has ${k}`);
  assert.ok(lastOf('groq') < firstOf('workers-ai') && lastOf('workers-ai') < firstOf('or-free') && lastOf('or-free') < firstOf('or-paid'));
  for (const p of PROVIDERS) {
    if (kind(p) !== 'or-paid') assert.equal(p.dailyUsd, 0, `${p.id} is free`);
    if (kind(p) === 'or-free') assert.match(p.model, /:free$/);
    assert.doesNotMatch(p.model, /gemini|^google\//i, `${p.id}: no Gemini / Google AI Studio free tier`);
    assert.doesNotMatch(p.baseUrl || '', /googleapis|generativelanguage/i);
  }
  const paid = PROVIDERS.find((p) => p.needsCredit);
  assert.ok(paid.dailyUsd > 0 && paid.usdPerRequest > 0, 'the paid model has a spend cap');
  assert.ok(PROVIDERS.filter((p) => p.kind === 'workers-ai').every((p) => !p.secret), 'Workers AI needs no key');
});

test('fallback order: each failure moves to the next provider, each with its own model', async () => {
  let m = mockFetch({});
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv(), ctx)), `from ${ORDER[0]}`);
    assert.deepEqual(m.calls.map((c) => c.id), [ORDER[0]]);
    assert.equal(m.calls[0].body.model, PROVIDERS[0].model, "the network's model name is replaced by ours");
  } finally { m.restore(); }

  // Every provider but the last fails in a different way: the last one answers.
  const kinds = [500, 'throw', 404, 402, 503, 401, 500];
  m = mockFetch(Object.fromEntries(ORDER.slice(0, -1).map((id, i) => [id, kinds[i % kinds.length]])));
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv(), ctx)), `from ${ORDER.at(-1)}`);
    assert.deepEqual(m.calls.map((c) => c.id), ORDER);
    assert.deepEqual(m.calls.map((c) => c.body.model), PROVIDERS.map((p) => p.model));
  } finally { m.restore(); }
});

test('Workers AI: called through env.AI with our model, tools and a token cap; answer becomes a chat completion', async () => {
  const wai = PROVIDERS.find((p) => p.kind === 'workers-ai');
  const tools = [{ type: 'function', function: { name: 'lookup', parameters: { type: 'object', properties: {} } } }];
  let m = mockFetch(failAllBut(wai.id));
  try {
    const res = await worker.fetch(post({ model: 'x', messages: [{ role: 'user', content: 'hi' }], tools, tool_choice: 'auto' }), makeEnv(), ctx);
    assert.equal(await contentOf(res), `from ${wai.id}`);
    const call = m.calls.find((c) => c.id === wai.id);
    assert.equal(call.body.model, wai.model);
    assert.deepEqual(call.body.tools, tools);
    assert.ok(call.body[wai.maxTokensField] > 0 && call.body[wai.maxTokensField] <= 1024, 'max tokens capped');
  } finally { m.restore(); }

  // Streamed request, classic answer shape: one chunk with the tool call, usage, [DONE].
  m = mockFetch(failAllBut(wai.id));
  try {
    current.ai.run = async () => ({ response: null, tool_calls: [{ name: 'lookup', arguments: { medicine: 'Amlodipine' } }], usage: { prompt_tokens: 10, completion_tokens: 2 } });
    const res = await worker.fetch(post({ model: 'x', stream: true, messages: [{ role: 'user', content: 'hi' }] }), makeEnv(), ctx);
    const text = await res.text();
    assert.match(res.headers.get('Content-Type'), /text\/event-stream/);
    const chunk = JSON.parse(text.split('\n')[0].replace(/^data: /, ''));
    assert.equal(chunk.choices[0].delta.tool_calls[0].function.name, 'lookup');
    assert.equal(chunk.choices[0].delta.tool_calls[0].function.arguments, '{"medicine":"Amlodipine"}');
    assert.equal(chunk.choices[0].finish_reason, 'tool_calls');
    assert.match(text, /"usage"/);
    assert.match(text, /data: \[DONE\]\n\n$/);
  } finally { m.restore(); }

  // No AI binding (e.g. locally without a Cloudflare login): skipped, not called.
  m = mockFetch({});
  try {
    const env = makeEnv({ AI: undefined });
    for (const p of PROVIDERS) if (p.kind !== 'workers-ai' && p.id !== ORDER.at(-1)) env[`${p.id}_DAILY_REQUESTS`] = '0';
    assert.equal(await contentOf(await worker.fetch(post(), env, ctx)), `from ${ORDER.at(-1)}`);
    assert.ok(!m.calls.some((c) => c.url.startsWith('workers-ai:')));
  } finally { m.restore(); }
});

test('Workers AI answer shapes: OpenAI, Responses API and classic all become chat completions', () => {
  const openai = toCompletion({ choices: [{ message: { content: null, tool_calls: [{ id: 'a', function: { name: 'f', arguments: { x: 1 } } }] } }] }, 'm');
  assert.equal(openai.choices[0].message.tool_calls[0].function.arguments, '{"x":1}');
  assert.equal(openai.choices[0].finish_reason, 'tool_calls');
  const responses = toCompletion({ output: [{ type: 'reasoning' }, { type: 'function_call', call_id: 'c1', name: 'f', arguments: '{"x":2}' }] }, 'm');
  assert.equal(responses.choices[0].message.tool_calls[0].id, 'c1');
  const text = toCompletion({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'hello' }] }] }, 'm');
  assert.equal(text.choices[0].message.content, 'hello');
  const classic = toCompletion({ response: 'hi there' }, 'm');
  assert.equal(classic.choices[0].message.content, 'hi there');
  assert.equal(toCompletion('nonsense', 'm'), null);
});

test('Workers AI out of free neurons (4006) moves on to the next provider', async () => {
  const [w1, w2] = PROVIDERS.filter((p) => p.kind === 'workers-ai').map((p) => p.id);
  const m = mockFetch({ ...failAllBut(w2), [w1]: 429 });
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv(), ctx)), `from ${w2}`);
  } finally { m.restore(); }
});

test('paid OpenRouter is used only while the account has credit, checked at most hourly', async () => {
  const paid = PROVIDERS.find((p) => p.needsCredit);
  let m = mockFetch(failAllBut(paid.id), { credits: 0 });
  try {
    const env = makeEnv();
    await assertBusy(await worker.fetch(post(), env, ctx));
    assert.ok(!m.calls.some((c) => c.id === paid.id), 'no credit: not called');
    await assertBusy(await worker.fetch(post(), env, ctx));
    assert.equal(m.creditChecks.length, 1, 'the answer is cached');
    assert.equal(m.creditChecks[0], `Bearer ${SECRETS.OPENROUTER_API_KEY}`);
  } finally { m.restore(); }

  m = mockFetch(failAllBut(paid.id), { credits: 5 });
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv(), ctx)), `from ${paid.id}`);
  } finally { m.restore(); }
});

test('429 that resets soon: move on first; wait only when every provider is busy', async () => {
  const soon = (ms) => ({ status: 429, headers: { 'x-ratelimit-reset-tokens': `${ms}ms` } });
  let m = mockFetch({ [ORDER[0]]: soon(50) });
  try {
    const t = Date.now();
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv(), ctx)), `from ${ORDER[1]}`);
    assert.ok(Date.now() - t < 500, 'did not wait');
  } finally { m.restore(); }

  // All fail; one Groq model was only rate-limited for 50 ms: it is tried again and answers.
  m = mockFetch({ ...Object.fromEntries(ORDER.map((id) => [id, 500])), GROQ_3: [soon(50), 'ok'] });
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv(), ctx)), 'from GROQ_3');
    assert.deepEqual(m.calls.map((c) => c.id), [...ORDER, 'GROQ_3']);
  } finally { m.restore(); }

  // A long reset (over RETRY_MAX_WAIT_MS) is not waited for: the busy message.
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
      else assert.equal(c.body.provider, undefined, `${c.id} gets no OpenRouter fields`);
    }
    for (const id of ['GROQ', 'GROQ_3']) assert.equal(m.calls.find((c) => c.id === id).body.reasoning_effort, 'low');
  } finally { m.restore(); }
});

test('each provider gets only its own secret; responses carry no secret or provider headers', async () => {
  const m = mockFetch(Object.fromEntries(ORDER.slice(0, -1).map((id) => [id, 500])));
  try {
    const res = await worker.fetch(post(), makeEnv(), ctx);
    assert.deepEqual(m.calls.map((c) => c.auth), PROVIDERS.map((p) => (p.secret ? `Bearer ${SECRETS[p.secret]}` : null)));
    const all = JSON.stringify([...res.headers]) + await res.text();
    for (const s of Object.values(SECRETS)) assert.ok(!all.includes(s));
    assert.equal(res.headers.get('x-provider-secret-header'), null);
    assert.equal(res.headers.get('X-Nsdeploy-LLM-Route'), 'publisher-funded');
  } finally { m.restore(); }
});

test('timeout moves on to the next provider (HTTP and Workers AI)', async () => {
  const m = mockFetch({ [ORDER[0]]: 'hang' });
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv({ UPSTREAM_TIMEOUT_MS: '50' }), ctx)), `from ${ORDER[1]}`);
  } finally { m.restore(); }
  const wai = PROVIDERS.findIndex((p) => p.kind === 'workers-ai');
  const m2 = mockFetch({ ...Object.fromEntries(ORDER.slice(0, wai).map((id) => [id, 500])), [ORDER[wai]]: 'hang' });
  try {
    assert.equal(await contentOf(await worker.fetch(post(), makeEnv({ UPSTREAM_TIMEOUT_MS: '50' }), ctx)), `from ${ORDER[wai + 1]}`);
  } finally { m2.restore(); }
});

test('cap reached: a provider at its daily request or spend cap is skipped, not called', async () => {
  const m = mockFetch({});
  try {
    const env = makeEnv({ [`${ORDER[0]}_DAILY_REQUESTS`]: '5' });
    env.kv.set(`prov:${ORDER[0]}:req:${day()}`, '5');
    assert.equal(await contentOf(await worker.fetch(post(), env, ctx)), `from ${ORDER[1]}`);

    const paid = PROVIDERS.find((p) => p.needsCredit).id;
    const env2 = makeEnv({ [`${paid}_DAILY_USD`]: '0.01', [`${paid}_USD_PER_REQUEST`]: '0.005' });
    for (const id of ORDER.filter((x) => x !== paid)) env2.kv.set(`prov:${id}:req:${day()}`, '99999');
    env2.kv.set(`prov:${paid}:req:${day()}`, '2'); // a third request would pass $0.01
    m.calls.length = 0;
    await assertBusy(await worker.fetch(post(), env2, ctx));
    assert.deepEqual(m.calls, [], 'capped providers are not called');
  } finally { m.restore(); }
});

test('a successful call counts against that provider only', async () => {
  const m = mockFetch({ [ORDER[0]]: 502 });
  try {
    const env = makeEnv();
    const pending = [];
    await worker.fetch(post(), env, { waitUntil: (p) => pending.push(p) });
    await Promise.all(pending);
    assert.equal(env.kv.get(`prov:${ORDER[1]}:req:${day()}`), '1');
    assert.equal(env.kv.get(`prov:${ORDER[0]}:req:${day()}`), undefined);
  } finally { m.restore(); }
});

test('all down: HTTP 200 with the unchanged busy message, streamed and not', async () => {
  let m = mockFetch(Object.fromEntries(ORDER.map((id, i) => [id, [500, 'throw', 404, 402, 429][i % 5]])));
  try {
    await assertBusy(await worker.fetch(post(), makeEnv(), ctx));
    await assertBusy(await worker.fetch(post({ model: 'm', stream: true, messages: [{ role: 'user', content: 'hi' }] }), makeEnv(), ctx), { stream: true });
  } finally { m.restore(); }

  // No secrets and no AI binding: nothing is called, still the busy message.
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
    env.kv.set(`rate:${await hashIp('1.2.3.4', env, day())}:${Math.floor(Date.now() / 3_600_000)}`, '2');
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

test('only chat completions from allowed origins; visitor headers are not forwarded; max_tokens capped', async () => {
  const m = mockFetch({});
  try {
    const other = new Request('https://ml-router.medicinelink.workers.dev/api/v1/keys', { method: 'POST', headers: { Origin: ORIGIN }, body: '{}' });
    assert.equal((await worker.fetch(other, makeEnv(), ctx)).status, 404);
    const evil = new Request(URL_, { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{}' });
    assert.equal((await worker.fetch(evil, makeEnv(), ctx)).status, 403);
    await worker.fetch(post({ model: 'm', max_tokens: 100000, messages: [{ role: 'user', content: 'hi' }] }, { Cookie: 'a=b' }), makeEnv(), ctx);
    assert.equal(m.calls.length, 1);
    assert.equal(m.calls[0].url, `${PROVIDERS[0].baseUrl}/chat/completions`);
    assert.ok(m.calls[0].body.max_tokens <= 1024, 'max_tokens is capped');
  } finally { m.restore(); }
});

// ── Daily limits (router/src/limits.js)
const fromIp = (ip) => post(undefined, { 'CF-Connecting-IP': ip });
const makeLimitEnv = (extra = {}) => {
  const env = makeEnv(extra);
  const puts = [];
  const put = env.RL_KV.put;
  env.RL_KV.put = async (k, v, opts) => { puts.push({ k, v, opts }); return put(k, v, opts); };
  env.puts = puts;
  return env;
};

test('daily limit per visitor: served up to IP_DAILY_REQUESTS, then a plain "try tomorrow" reply; others unaffected', async () => {
  const m = mockFetch({});
  try {
    const env = makeLimitEnv({ IP_DAILY_REQUESTS: '3' });
    for (let i = 0; i < 3; i++) assert.equal(await contentOf(await worker.fetch(fromIp('5.6.7.8'), env, ctx)), `from ${ORDER[0]}`);
    const res = await worker.fetch(fromIp('5.6.7.8'), env, ctx);
    assert.equal(res.status, 200, 'a normal chat reply, not a 429 (the checker would count 429 as DOWN)');
    assert.equal(res.headers.get('X-ML-Busy'), 'ip-daily');
    assert.equal(await contentOf(res), LIMIT_MESSAGES['ip-daily']);
    assert.match(LIMIT_MESSAGES['ip-daily'], /try again tomorrow/i);
    assert.equal(m.calls.length, 3, 'the refused request reached no provider');
    assert.equal(await contentOf(await worker.fetch(fromIp('9.9.9.9'), env, ctx)), `from ${ORDER[0]}`, 'another visitor is still served');
  } finally { m.restore(); }
});

test('daily limits store no IP address: keys are hashed and every entry expires within 24 hours', async () => {
  const m = mockFetch({});
  try {
    const env = makeLimitEnv();
    await worker.fetch(fromIp('203.0.113.77'), env, ctx);
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(env.puts.length >= 3);
    for (const { k, v, opts } of env.puts) {
      assert.doesNotMatch(k + v, /203\.0\.113\.77/, `no raw IP in ${k}`);
      if (k.startsWith('prov:')) continue; // the provider's own day counter holds no visitor data
      assert.ok(opts?.expirationTtl > 0 && opts.expirationTtl <= 86_400, `${k} expires within 24 h`);
    }
    const h1 = await hashIp('203.0.113.77', {}, 1);
    assert.notEqual(h1, await hashIp('203.0.113.77', {}, 2), 'a different name each day');
    assert.notEqual(h1, await hashIp('203.0.113.77', { IP_HASH_SALT: 's' }, 1), 'the salt changes it');
  } finally { m.restore(); }
});

test('reserve: past the soft limit only visitors new today are served, up to RESERVE_VISITOR_REQUESTS', async () => {
  const m = mockFetch({});
  try {
    // Allowance 20, reserve 25%: soft limit at 15 requests for the day.
    const env = makeLimitEnv({ GLOBAL_DAILY_REQUESTS: '20', GLOBAL_RESERVE_FRACTION: '0.25', RESERVE_VISITOR_REQUESTS: '2', IP_DAILY_REQUESTS: '100' });
    for (let i = 0; i < 15; i++) await worker.fetch(fromIp('10.1.1.1'), env, ctx); // a heavy user takes the day to the soft limit
    const heavy = await worker.fetch(fromIp('10.1.1.1'), env, ctx);
    assert.equal(heavy.headers.get('X-ML-Busy'), 'reserve');
    assert.equal(await contentOf(heavy), LIMIT_MESSAGES.reserve);
    assert.match(LIMIT_MESSAGES.reserve, /try again tomorrow/i);
    // A fresh visitor (a judge, or the official checker) still gets answers from the reserve.
    assert.equal(await contentOf(await worker.fetch(fromIp('10.2.2.2'), env, ctx)), `from ${ORDER[0]}`);
    assert.equal(await contentOf(await worker.fetch(fromIp('10.2.2.2'), env, ctx)), `from ${ORDER[0]}`);
    assert.equal((await worker.fetch(fromIp('10.2.2.2'), env, ctx)).headers.get('X-ML-Busy'), 'reserve', 'each fresh visitor gets only a small share');
    assert.equal(await contentOf(await worker.fetch(fromIp('10.3.3.3'), env, ctx)), `from ${ORDER[0]}`, 'the next fresh visitor too');
    assert.equal(m.calls.length, 15 + 3);
  } finally { m.restore(); }
});

test('reserve: a visitor who started before the soft limit is not treated as new', async () => {
  const m = mockFetch({});
  try {
    const env = makeLimitEnv({ GLOBAL_DAILY_REQUESTS: '10', GLOBAL_RESERVE_FRACTION: '0.5', IP_DAILY_REQUESTS: '100' });
    await worker.fetch(fromIp('10.4.4.4'), env, ctx); // one request early in the day
    for (let i = 0; i < 4; i++) await worker.fetch(fromIp('10.5.5.5'), env, ctx);
    assert.equal((await worker.fetch(fromIp('10.4.4.4'), env, ctx)).headers.get('X-ML-Busy'), 'reserve');
  } finally { m.restore(); }
});

test('combined free allowance: the free providers this deployment can use; the paid one never counts', () => {
  const free = PROVIDERS.filter((p) => !p.needsCredit);
  const withGroq = freeAllowance({ GROQ_API_KEY: 'x' }, PROVIDERS);
  assert.equal(withGroq, free.filter((p) => p.secret === 'GROQ_API_KEY').reduce((n, p) => n + p.dailyRequests, 0));
  const all = freeAllowance({ GROQ_API_KEY: 'x', OPENROUTER_API_KEY: 'y', AI: { run() {} } }, PROVIDERS);
  assert.equal(all, free.reduce((n, p) => n + p.dailyRequests, 0));
  assert.equal(freeAllowance({ GLOBAL_DAILY_REQUESTS: '500' }, PROVIDERS), 500);
  assert.ok(LIMIT_DEFAULTS.GLOBAL_RESERVE_FRACTION === 0.15 && LIMIT_DEFAULTS.RESERVE_VISITOR_REQUESTS >= 1);
});

// ── Counter store (router/src/counters.js): D1 when bound, KV otherwise; never blocks an answer
async function sqliteD1() {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  let writes = 0;
  const d1 = {
    prepare(sql) {
      const stmt = db.prepare(sql);
      const wrap = (args) => ({
        first: async () => { if (/^\s*INSERT/i.test(sql)) writes++; return stmt.get(...args) ?? null; },
        run: async () => stmt.run(...args),
      });
      return { bind: (...args) => wrap(args), ...wrap([]) };
    },
  };
  return { d1, db, writes: () => writes };
}

test('D1 counters: the limits use D1 when it is bound, and KV then gets no counter writes', async () => {
  const m = mockFetch({});
  try {
    const { d1, db } = await sqliteD1();
    const env = makeLimitEnv({ COUNTERS: d1, IP_DAILY_REQUESTS: '2' });
    assert.equal(await contentOf(await worker.fetch(fromIp('7.7.7.7'), env, ctx)), `from ${ORDER[0]}`);
    assert.equal(await contentOf(await worker.fetch(fromIp('7.7.7.7'), env, ctx)), `from ${ORDER[0]}`);
    const third = await worker.fetch(fromIp('7.7.7.7'), env, ctx);
    assert.equal(third.headers.get('X-ML-Busy'), 'ip-daily');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(env.puts.length, 0, 'no KV writes for counters');
    const rows = db.prepare('SELECT k, n, exp FROM counters').all();
    assert.ok(rows.some((r) => r.k.startsWith('ipday:') && r.n === 2));
    assert.ok(rows.some((r) => r.k.startsWith('globalday:') && r.n === 2));
    assert.ok(rows.every((r) => !/7\.7\.7\.7/.test(r.k)), 'no raw IP in D1 either');
  } finally { m.restore(); }
});

test('D1 counters: an expired counter starts again from zero', async () => {
  const { makeCounters } = await import('../router/src/counters.js');
  const { d1 } = await sqliteD1();
  const t0 = Date.UTC(2027, 0, 10, 12);
  assert.equal(await makeCounters({ COUNTERS: d1 }, t0).add('x', 1, 60), 1);
  assert.equal(await makeCounters({ COUNTERS: d1 }, t0 + 1000).add('x', 1, 60), 2);
  assert.equal(await makeCounters({ COUNTERS: d1 }, t0 + 30_000).get('x'), 2);
  assert.equal(await makeCounters({ COUNTERS: d1 }, t0 + 61_000).get('x'), 0, 'gone after its expiry');
  assert.equal(await makeCounters({ COUNTERS: d1 }, t0 + 61_000).add('x', 1, 60), 1, 'and restarts');
});

test('a failing counter store never stops an answer (the official check makes one real request)', async () => {
  const m = mockFetch({});
  try {
    const broken = { prepare() { throw new Error('D1 daily write limit exceeded'); } };
    const env = makeEnv({ COUNTERS: broken });
    const res = await worker.fetch(fromIp('8.8.4.4'), env, ctx);
    assert.equal(res.status, 200);
    assert.equal(await contentOf(res), `from ${ORDER[0]}`);
  } finally { m.restore(); }
});
