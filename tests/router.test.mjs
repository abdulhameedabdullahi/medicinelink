// The publisher-funded worker must never accept or forward a visitor's key.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../router/src/index.js';

const ORIGIN = 'https://medicinelink.netlify.app';
function env() {
  const kv = new Map();
  return { OPENROUTER_API_KEY: 'server-side-secret', RL_KV: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
}
const ctx = { waitUntil() {} };

test('POST with a visitor Authorization header is refused and never forwarded', async () => {
  const seen = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (req) => { seen.push(req); return new Response('{}'); };
  try {
    for (const h of [{ Authorization: 'Bearer sk-test-DISQ-CHECK' }, { 'x-api-key': 'sk-test-DISQ-CHECK' }]) {
      const res = await worker.fetch(new Request('https://ml-router.medicinelink.workers.dev/api/v1/chat/completions', {
        method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...h }, body: '{}',
      }), env(), ctx);
      assert.equal(res.status, 400);
      assert.match(await res.text(), /visitor_key_refused/);
    }
    assert.equal(seen.length, 0, 'nothing reached the upstream provider');
  } finally { globalThis.fetch = orig; }
});

test('preflight asking for Authorization is refused; CORS never advertises it', async () => {
  const pre = await worker.fetch(new Request('https://ml-router.medicinelink.workers.dev/api/v1/chat/completions', {
    method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' },
  }), env(), ctx);
  assert.equal(pre.status, 403);
  const ok = await worker.fetch(new Request('https://ml-router.medicinelink.workers.dev/api/v1/chat/completions', {
    method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type' },
  }), env(), ctx);
  assert.equal(ok.status, 204);
  assert.doesNotMatch(ok.headers.get('Access-Control-Allow-Headers'), /authorization/i);
});

test('keyless POST is forwarded with only the server key and an allow-listed header set', async () => {
  let up;
  const orig = globalThis.fetch;
  globalThis.fetch = async (req) => { up = req; return new Response('{"ok":1}', { headers: { 'Content-Type': 'application/json' } }); };
  try {
    const res = await worker.fetch(new Request('https://ml-router.medicinelink.workers.dev/api/v1/chat/completions', {
      method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: 'a=b' }, body: '{}',
    }), env(), ctx);
    assert.equal(res.status, 200);
    assert.equal(up.url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(up.headers.get('Authorization'), 'Bearer server-side-secret');
    assert.equal(up.headers.get('Cookie'), null);
  } finally { globalThis.fetch = orig; }
});
