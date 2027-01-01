// The hold API in the worker: create, status, list, confirm, decline, expiry, rate limit,
// unknown id, PIN, origin rules, input validation and what it never stores or logs.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../router/src/index.js';
import { HOLD_TTL_SECONDS, newHoldId } from '../router/src/holds.js';

const PH1 = 'https://ml-pharmacies-kano.netlify.app'; // Al-Hasan Pharmacy's host
const PH2 = 'https://ml-pharmacies-lagos.netlify.app'; // another place's host
const PATIENT = 'https://medicinelink.netlify.app';
const BASE = 'https://ml-router.medicinelink.workers.dev';
const PIN1 = '482193';

/** KV with expirationTtl, read against the (mockable) clock. */
function makeEnv(extra = {}) {
  const kv = new Map();
  return {
    PIN_AL_HASAN_PHARMACY: PIN1, PIN_YABA_LAGOON_PHARMACY: '593204', ...extra, kv,
    RL_KV: {
      get: async (k) => { const e = kv.get(k); if (!e) return null; if (e.exp && e.exp <= Date.now()) { kv.delete(k); return null; } return e.v; },
      put: async (k, v, opts = {}) => { kv.set(k, { v: String(v), exp: opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : null }); },
    },
  };
}
const ctx = { waitUntil() {} };

function req(method, path, { origin = PH1, body, pin, ip = '203.0.113.5', headers = {} } = {}) {
  const h = { Origin: origin, 'CF-Connecting-IP': ip, ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (pin !== undefined) h['X-ML-Pin'] = pin;
  return new Request(`${BASE}${path}`, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
}
const call = (env, ...a) => worker.fetch(req(...a), env, ctx);
const inHours = (h) => new Date(Date.now() + h * 3600_000).toISOString();
const good = (over = {}) => ({ pharmacy_id: 'al-hasan-pharmacy', item: 'Amlodipine 5 mg tablet', quantity: 1, first_name: 'Musa', pick_up_by: inHours(3), ...over });

async function create(env, over = {}, opts = {}) {
  const res = await call(env, 'POST', '/api/holds', { body: good(over), ...opts });
  return { res, data: await res.json() };
}

test('create: 201, unguessable id, pending, public view has no name', async () => {
  const env = makeEnv();
  const { res, data } = await create(env);
  assert.equal(res.status, 201);
  assert.match(data.hold_id, /^h_[A-Za-z0-9_-]{22}$/);
  assert.equal(data.status, 'pending');
  assert.equal(data.item, 'Amlodipine 5 mg tablet');
  assert.equal(data.first_name, undefined);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), PH1);
  const stored = JSON.parse(env.kv.get(`hold:${data.hold_id}`).v);
  assert.deepEqual(Object.keys(stored).sort(), ['created_at', 'expires_at', 'first_name', 'id', 'item', 'pharmacy_id', 'pick_up_by', 'quantity', 'status'].sort());
  // 24 h deletion is set on the KV record itself.
  assert.ok(Math.abs(env.kv.get(`hold:${data.hold_id}`).exp - (Date.now() + HOLD_TTL_SECONDS * 1000)) < 5000);
});

test('ids are unique and 128-bit', () => {
  const ids = new Set(Array.from({ length: 2000 }, newHoldId));
  assert.equal(ids.size, 2000);
});

test('status: patient app reads it by id; unknown id is 404', async () => {
  const env = makeEnv();
  const { data } = await create(env);
  const res = await call(env, 'GET', `/api/holds/${data.hold_id}`, { origin: PATIENT });
  assert.equal(res.status, 200);
  const s = await res.json();
  assert.equal(s.status, 'pending');
  assert.equal(s.first_name, undefined);
  assert.equal(s.whatsapp, undefined);
  const unknown = await call(env, 'GET', `/api/holds/${newHoldId()}`, { origin: PATIENT });
  assert.equal(unknown.status, 404);
  const malformed = await call(env, 'GET', '/api/holds/..%2F..%2Fidx:al-hasan-pharmacy', { origin: PATIENT });
  assert.equal(malformed.status, 404);
});

test('list needs the right PIN on the pharmacy origin; shows name for the pharmacist', async () => {
  const env = makeEnv();
  const { data } = await create(env, { whatsapp: '+234 000 000 0009' });
  assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds')).status, 401);
  assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: '000000' })).status, 401);
  assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: PIN1, origin: PATIENT })).status, 403);
  assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: PIN1, origin: PH2 })).status, 403);
  const res = await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: PIN1 });
  assert.equal(res.status, 200);
  const list = await res.json();
  assert.equal(list.holds.length, 1);
  assert.equal(list.holds[0].hold_id, data.hold_id);
  assert.equal(list.holds[0].first_name, 'Musa');
  assert.equal(list.holds[0].whatsapp, '+2340000000009');
});

test('confirm: held until the pick-up time by default, or the time the pharmacist sets', async () => {
  const env = makeEnv();
  const { data } = await create(env);
  const res = await call(env, 'POST', `/api/holds/${data.hold_id}/decision`, { pin: PIN1, body: { decision: 'hold' } });
  assert.equal(res.status, 200);
  const d = await res.json();
  assert.equal(d.status, 'held');
  assert.equal(d.held_until, data.pick_up_by);
  const s = await (await call(env, 'GET', `/api/holds/${data.hold_id}`, { origin: PATIENT })).json();
  assert.equal(s.status, 'held');

  const { data: d2 } = await create(env);
  const until = inHours(5);
  const r2 = await (await call(env, 'POST', `/api/holds/${d2.hold_id}/decision`, { pin: PIN1, body: { decision: 'hold', held_until: until } })).json();
  assert.equal(r2.held_until, until);
  // Answered once only.
  assert.equal((await call(env, 'POST', `/api/holds/${d2.hold_id}/decision`, { pin: PIN1, body: { decision: 'decline' } })).status, 409);
});

test('decline', async () => {
  const env = makeEnv();
  const { data } = await create(env);
  const d = await (await call(env, 'POST', `/api/holds/${data.hold_id}/decision`, { pin: PIN1, body: { decision: 'decline' } })).json();
  assert.equal(d.status, 'declined');
  assert.equal(d.held_until, undefined);
});

test('decision: wrong PIN, other pharmacy, bad body, held_until out of range', async () => {
  const env = makeEnv();
  const { data } = await create(env);
  const path = `/api/holds/${data.hold_id}/decision`;
  assert.equal((await call(env, 'POST', path, { pin: 'nope', body: { decision: 'hold' } })).status, 401);
  assert.equal((await call(env, 'POST', path, { origin: PH2, pin: '593204', body: { decision: 'hold' } })).status, 403);
  assert.equal((await call(env, 'POST', path, { origin: PATIENT, pin: PIN1, body: { decision: 'hold' } })).status, 403);
  assert.equal((await call(env, 'POST', path, { pin: PIN1, body: { decision: 'maybe' } })).status, 400);
  assert.equal((await call(env, 'POST', path, { pin: PIN1, body: { decision: 'hold', extra: 1 } })).status, 400);
  assert.equal((await call(env, 'POST', path, { pin: PIN1, body: { decision: 'hold', held_until: inHours(30) } })).status, 400);
  assert.equal((await call(env, 'POST', path, { pin: PIN1, body: { decision: 'hold', held_until: inHours(-1) } })).status, 400);
  assert.equal((await call(env, 'POST', `/api/holds/${newHoldId()}/decision`, { pin: PIN1, body: { decision: 'hold' } })).status, 404);
});

test('expiry: gone after 24 hours, from status and list', async (t) => {
  const env = makeEnv();
  const { data } = await create(env);
  const realNow = Date.now;
  t.after(() => { Date.now = realNow; });
  const later = realNow() + HOLD_TTL_SECONDS * 1000 + 1000;
  Date.now = () => later;
  assert.equal((await call(env, 'GET', `/api/holds/${data.hold_id}`, { origin: PATIENT })).status, 404);
  const list = await (await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: PIN1 })).json();
  assert.equal(list.holds.length, 0);
  assert.equal((await call(env, 'POST', `/api/holds/${data.hold_id}/decision`, { pin: PIN1, body: { decision: 'hold' } })).status, 404);
});

test('rate limit: 10 creates per IP per hour, other IPs unaffected', async () => {
  const env = makeEnv();
  for (let i = 0; i < 10; i++) assert.equal((await create(env)).res.status, 201);
  const { res, data } = await create(env);
  assert.equal(res.status, 429);
  assert.equal(data.error, 'rate_limited');
  assert.equal((await create(env, {}, { ip: '198.51.100.7' })).res.status, 201);
});

test('PIN guessing is locked after 10 failures per IP per hour', async () => {
  const env = makeEnv();
  for (let i = 0; i < 10; i++) assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: `${i}` })).status, 401);
  assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: PIN1 })).status, 429);
});

test('a pharmacy with no PIN secret cannot be read', async () => {
  const env = makeEnv({ PIN_AL_HASAN_PHARMACY: '' });
  assert.equal((await call(env, 'GET', '/api/pharmacies/al-hasan-pharmacy/holds', { pin: '' })).status, 503);
});

test('create: only from that pharmacy\'s own origin', async () => {
  const env = makeEnv();
  assert.equal((await create(env, {}, { origin: PATIENT })).res.status, 403);
  assert.equal((await create(env, {}, { origin: PH2 })).res.status, 403);
  const evil = await call(env, 'POST', '/api/holds', { origin: 'https://evil.example', body: good() });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get('Access-Control-Allow-Origin'), null);
});

test('input validation: HTML in names, lengths, quantity, times, unknown fields', async () => {
  const env = makeEnv();
  const bad = [
    { first_name: '<img src=x onerror=alert(1)>' },
    { first_name: 'Musa"><script>' },
    { first_name: 'A'.repeat(41) },
    { first_name: '' },
    { first_name: 'Musa123' },
    { item: '<b>Amlodipine</b>' },
    { item: 'x'.repeat(121) },
    { quantity: 0 }, { quantity: 21 }, { quantity: 1.5 }, { quantity: '2' },
    { pick_up_by: 'tomorrow' }, { pick_up_by: inHours(26) }, { pick_up_by: inHours(-2) },
    { whatsapp: 'call me' }, { whatsapp: '123' },
    { pharmacy_id: 'pharmacy-9' }, { pharmacy_id: '../idx' },
    { diagnosis: 'high blood pressure' },
  ];
  for (const over of bad) {
    const { res } = await create(env, over, { ip: `10.0.0.${bad.indexOf(over)}` });
    assert.equal(res.status, 400, JSON.stringify(over));
  }
  assert.equal((await call(env, 'POST', '/api/holds', { body: '{not json' })).status, 400);
  assert.equal((await call(env, 'POST', '/api/holds', { body: { ...good(), first_name: 'Musa', item: 'A'.repeat(100), pad: 'x'.repeat(3000) } })).status, 413);
  // Names in other scripts are fine.
  assert.equal((await create(env, { first_name: "Ɗan-Musa O'Neil" }, { ip: '10.9.9.9' })).res.status, 201);
});

test('CORS: preflight for our origins only, never Authorization', async () => {
  const env = makeEnv();
  const ok = await worker.fetch(new Request(`${BASE}/api/holds`, { method: 'OPTIONS', headers: { Origin: PH1, 'Access-Control-Request-Headers': 'content-type,x-ml-pin' } }), env, ctx);
  assert.equal(ok.status, 204);
  assert.match(ok.headers.get('Access-Control-Allow-Headers'), /X-ML-Pin/);
  assert.doesNotMatch(ok.headers.get('Access-Control-Allow-Headers'), /Authorization/i);
  const evil = await worker.fetch(new Request(`${BASE}/api/holds`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env, ctx);
  assert.equal(evil.status, 403);
  const keyed = await call(env, 'POST', '/api/holds', { body: good(), headers: { Authorization: 'Bearer sk-test' } });
  assert.equal(keyed.status, 400);
});

test('logs carry no names, items, numbers or ids', async (t) => {
  const env = makeEnv();
  const lines = [];
  const orig = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  t.after(() => { console.log = orig; });
  const { data } = await create(env, { whatsapp: '+2340000000009' });
  await call(env, 'POST', `/api/holds/${data.hold_id}/decision`, { pin: PIN1, body: { decision: 'hold' } });
  console.log = orig;
  const all = lines.join('\n');
  for (const secret of ['Musa', 'Amlodipine', '2340000000009', data.hold_id, PIN1]) assert.ok(!all.includes(secret), secret);
});
