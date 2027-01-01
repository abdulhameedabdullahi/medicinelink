// Published stock and listing in the worker: PIN, origin rules (five pharmacies share one
// origin), validation, privacy, and the read the pharmacy's agent and MedicineLink use.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../router/src/index.js';
import { validateStock, validateListing } from '../router/src/published.js';

const KANO = 'https://ml-pharmacies-kano.netlify.app';
const LAGOS = 'https://ml-pharmacies-lagos.netlify.app';
const PATIENT = 'https://medicinelink.netlify.app';
const BASE = 'https://ml-router.medicinelink.workers.dev';

function makeEnv(extra = {}) {
  const kv = new Map();
  return {
    PIN_FATIMAS_CHEMIST: '593204', PIN_AL_HASAN_PHARMACY: '482193', ...extra, kv,
    RL_KV: {
      get: async (k) => kv.get(k)?.v ?? null,
      put: async (k, v) => { kv.set(k, { v: String(v) }); },
      delete: async (k) => { kv.delete(k); },
    },
  };
}
const ctx = { waitUntil() {} };
function call(env, method, path, { origin = KANO, body, pin, ip = '203.0.113.9' } = {}) {
  const h = { Origin: origin, 'CF-Connecting-IP': ip };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (pin !== undefined) h['X-ML-Pin'] = pin;
  return worker.fetch(new Request(`${BASE}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx);
}
const item = (over = {}) => ({ medicine_name: 'Amlodipine', strength: '5 mg', form: 'tablet', availability: 'plenty', price_ngn: 1500, prescription_only: true, nafdac_number: 'A11-100718', ...over });
const STOCK = '/api/pharmacies/fatimas-chemist/stock';

test('nothing published: stock null, so the site uses its own stock.json', async () => {
  const env = makeEnv();
  const res = await call(env, 'GET', STOCK, { origin: PATIENT });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).stock, null);
});

test('publish needs the pharmacy PIN, from the pharmacy host', async () => {
  const env = makeEnv();
  const body = { privacy: { show_price: 'exact' }, items: [item()] };
  assert.equal((await call(env, 'PUT', STOCK, { body })).status, 401); // no PIN
  assert.equal((await call(env, 'PUT', STOCK, { body, pin: '482193' })).status, 401); // a neighbour's PIN on the same host
  assert.equal((await call(env, 'PUT', STOCK, { body, pin: '593204', origin: LAGOS })).status, 403); // another place's host
  assert.equal((await call(env, 'PUT', STOCK, { body, pin: '593204', origin: PATIENT })).status, 403);
  const ok = await call(env, 'PUT', STOCK, { body, pin: '593204' });
  assert.equal(ok.status, 200);
  const got = await (await call(env, 'GET', STOCK, { origin: PATIENT })).json();
  assert.equal(got.ok, true);
  assert.equal(got.stock.items[0].medicine_name, 'Amlodipine');
  assert.equal(got.stock.pharmacy_id, 'fatimas-chemist');
  assert.ok(Date.now() - Date.parse(got.stock.last_updated) < 5000, 'last_updated is set by the worker');
});

test('reset returns to the built-in stock', async () => {
  const env = makeEnv();
  await call(env, 'PUT', STOCK, { body: { items: [item()] }, pin: '593204' });
  assert.equal((await call(env, 'DELETE', STOCK, { pin: '593204' })).status, 200);
  assert.equal((await (await call(env, 'GET', STOCK, { origin: PATIENT })).json()).stock, null);
});

test('privacy: no exact quantities or prices unless the pharmacy shows them', () => {
  const hidden = validateStock({ privacy: { show_price: 'hidden', show_quantity: false }, items: [item({ quantity: 40 })] });
  assert.equal(hidden.value.items[0].price_ngn, undefined);
  assert.equal(hidden.value.items[0].price_policy, 'hidden');
  assert.equal(hidden.value.items[0].quantity, undefined);
  const range = validateStock({ privacy: { show_price: 'range' }, items: [item({ price_ngn: undefined, price_range: '₦1,000–2,000' })] });
  assert.equal(range.value.items[0].price_range, '₦1,000–2,000');
  assert.equal(range.value.items[0].price_ngn, undefined);
  const shown = validateStock({ privacy: { show_quantity: true }, items: [item({ quantity: 40 })] });
  assert.equal(shown.value.items[0].quantity, 40);
});

test('stock validation refuses HTML, unknown fields, bad forms and duplicates', () => {
  assert.match(validateStock({ items: [item({ medicine_name: '<script>x</script>' })] }).error, /medicine name/);
  assert.match(validateStock({ items: [item({ note: 'hi' })] }).error, /unexpected field/);
  assert.match(validateStock({ items: [item({ form: 'pill' })] }).error, /form must be/);
  assert.match(validateStock({ items: [item({ availability: 'lots' })] }).error, /availability/);
  assert.match(validateStock({ items: [item(), item()] }).error, /listed twice/);
  assert.match(validateStock({ items: [] }).error, /non-empty/);
  assert.match(validateStock({ items: [item()], extra: 1 }).error, /Unexpected field/);
  assert.match(validateStock({ items: [item({ nafdac_number: 'A11 "x"' })] }).error, /NAFDAC/);
});

test('listing: hours, phone and a dark-enough colour only', async () => {
  assert.ok(validateListing({ hours: { 'mon-sat': '08:00–20:00', sun: 'closed' }, accent: '#177a3e' }).value);
  assert.match(validateListing({ accent: '#FFFF00' }).error, /too light/);
  assert.match(validateListing({ hours: { 'mon-sat': '8am', sun: 'closed' } }).error, /Opening hours/);
  assert.match(validateListing({ name: 'Other' }).error, /Unexpected field/);
  const env = makeEnv();
  const path = '/api/pharmacies/fatimas-chemist/listing';
  assert.equal((await call(env, 'PUT', path, { body: { phone: '+234 000 000 0002' }, pin: '593204' })).status, 200);
  const got = await (await call(env, 'GET', path, { origin: KANO })).json();
  assert.equal(got.listing.phone, '+234 000 000 0002');
});

test('unknown pharmacy and unknown origin are refused', async () => {
  const env = makeEnv();
  assert.equal((await call(env, 'GET', '/api/pharmacies/no-such-place/stock', { origin: PATIENT })).status, 404);
  assert.equal((await call(env, 'GET', STOCK, { origin: 'https://evil.example' })).status, 403);
});
