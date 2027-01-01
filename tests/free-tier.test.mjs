// Pieces that keep a search inside free tiers: the page's pacer, matching a model's
// pharmacy name to the right pharmacy, and the pharmacy's small stock answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPacer, PACE } from '../patient-app/js/pace.js';
import { resolvePeer } from '../patient-app/js/peers.js';
import { stockAnswer, searchItems } from '../pharmacy-kit/template/js/stock-actions.js';

/** A fake clock: sleep moves time on instead of waiting. */
function clock() {
  let t = 1_000_000;
  return { now: () => t, sleep: async (ms) => { t += ms; }, get t() { return t; } };
}

test('pacer: calls start at least gapMs apart, in order', async () => {
  const c = clock();
  const p = createPacer({ gapMs: 1500, tokensPerMinute: 1e9, maxWaitMs: 8000, now: c.now, sleep: c.sleep });
  const starts = [];
  await Promise.all([1, 2, 3].map(async (i) => { await p.acquire(100); starts.push([i, c.t]); }));
  assert.deepEqual(starts.map(([i]) => i), [1, 2, 3]);
  assert.ok(starts[1][1] - starts[0][1] >= 1500 && starts[2][1] - starts[1][1] >= 1500);
});

test('pacer: waits for room in the one-minute token budget, but never longer than maxWaitMs', async () => {
  const c = clock();
  const p = createPacer({ gapMs: 0, tokensPerMinute: 10_000, maxWaitMs: 8000, now: c.now, sleep: c.sleep });
  assert.equal(await p.acquire(6000), 0);
  c.sleep(5000);
  const waited = await p.acquire(6000); // would need the first call to leave the window: 55 s
  assert.equal(waited, 8000, 'capped so the search still fits its 90 seconds');
  assert.ok(PACE.maxWaitMs * 6 < 90_000, 'six capped waits still leave time for the search');
});

test('pacer: under budget, no wait beyond the gap', async () => {
  const c = clock();
  const p = createPacer({ gapMs: 1000, tokensPerMinute: 14_000, maxWaitMs: 8000, now: c.now, sleep: c.sleep });
  assert.equal(await p.acquire(2000), 0);
  assert.equal(await p.acquire(2000), 1000);
});

const PEERS = [
  { slot: 'pharmacy_1', label: 'Al-Hasan Pharmacy', origin: 'http://localhost:8001', pharmacy: true },
  { slot: 'pharmacy_2', label: "Fatima's Chemist", origin: 'http://localhost:8002', pharmacy: true },
  { slot: 'pharmacy_3', label: 'Unity Pharmacy', origin: 'http://localhost:8003', pharmacy: true },
  { slot: 'nafdac_checker', label: 'NAFDAC Checker', origin: 'http://localhost:8004', pharmacy: false },
];

test('pharmacy names: the tool id, the label, or a renamed label all find the right pharmacy', () => {
  const slot = (row) => resolvePeer(PEERS, row)?.slot ?? null;
  assert.equal(slot({ pharmacy: 'pharmacy_2' }), 'pharmacy_2');
  assert.equal(slot({ pharmacy_name: 'pharmacy_1' }), 'pharmacy_1', 'the model put the tool id in the name');
  assert.equal(slot({ pharmacy_name: "Fatima's Chemist" }), 'pharmacy_2');
  assert.equal(slot({ pharmacy_name: "Fatima's Chemist, Kano" }), 'pharmacy_2', 'seen live on 30 Dec');
  assert.equal(slot({ pharmacy_name: 'Unity Pharmacy – Kano' }), 'pharmacy_3', 'seen live on 30 Dec');
  assert.equal(slot({ pharmacy_name: 'fatimas chemist' }), 'pharmacy_2');
  assert.equal(slot({ pharmacy: 'pharmacy_3', pharmacy_name: 'Al-Hasan Pharmacy' }), 'pharmacy_3', 'the tool id wins');
  assert.equal(slot({ pharmacy_name: 'NAFDAC Checker' }), null, 'not a pharmacy');
  assert.equal(slot({ pharmacy_name: 'Some Other Chemist' }), null);
  assert.equal(slot({}), null);
});

test('get_stock answers small: matched items, exact pharmacy name and contacts, nothing invented', () => {
  const stock = {
    last_updated: '2026-12-29T18:10:03.098Z',
    items: [
      { medicine_name: 'Amlodipine', strength: '5 mg', form: 'tablet', pack_size: '30 tablets', price_ngn: 1500, availability: 'plenty', prescription_only: true, nafdac_number: 'A11-100718', expiry_date: '2027-07-31' },
      { medicine_name: 'Amlodipine', strength: '10 mg', form: 'tablet', price_ngn: 2000, availability: 'few', prescription_only: true },
      { medicine_name: 'Paracetamol', strength: '500 mg', form: 'tablet', price_ngn: 300, price_policy: 'hidden', availability: 'plenty' },
    ],
  };
  const profile = { name: "Fatima's Chemist", address: '2 Sample Street (demo), Kano', phone: '+234 000 000 0002', whatsapp: '+2340000000002', hours: { mon: '8-20' } };
  const a = stockAnswer(stock, profile, { medicine: 'Amlodipine', strength: '5 mg' });
  assert.equal(a.pharmacy, "Fatima's Chemist");
  assert.equal(a.found, true);
  assert.equal(a.items.length, 1);
  assert.deepEqual(Object.keys(a.items[0]).sort(), ['availability', 'form', 'medicine_name', 'nafdac_number', 'prescription_only', 'price_ngn', 'strength']);
  assert.equal(a.last_updated, stock.last_updated);
  assert.equal(a.phone, profile.phone);
  assert.equal(a.hours, undefined, 'hours are for get_store_info');
  assert.ok(JSON.stringify(a).length < 450, `small answer (${JSON.stringify(a).length} chars)`);
  assert.equal(stockAnswer(stock, profile, { medicine: 'Paracetamol' }).items[0].price_ngn, undefined, 'a hidden price stays hidden');
  assert.equal(stockAnswer(stock, profile, { medicine: 'Insulin' }).found, false);
  assert.equal(searchItems(stock.items, 'amlodipine', null, 'tablets').length, 2, 'plural form still matches');
});

test('paced model calls are cut off after callTimeoutMs; other requests are untouched', async () => {
  const { paceModelCalls } = await import('../patient-app/js/pace.js');
  const seen = [];
  const target = {
    fetch: (input, init = {}) => new Promise((resolve, reject) => {
      seen.push({ input, signal: init.signal });
      if (!init.signal) return resolve('plain');
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    }),
  };
  paceModelCalls(target, { gapMs: 0, callTimeoutMs: 50 });
  assert.equal(await target.fetch('https://x.test/profile.json'), 'plain');
  const t0 = Date.now();
  await assert.rejects(target.fetch('https://x.test/v1/chat/completions', { method: 'POST', body: '{}' }), (e) => e.name === 'TimeoutError');
  assert.ok(Date.now() - t0 < 2000);
  // the caller's own abort still works
  const c = new AbortController();
  const p = target.fetch('https://x.test/v1/chat/completions', { method: 'POST', body: '{}', signal: c.signal });
  setTimeout(() => c.abort(new DOMException('stop', 'AbortError')), 5);
  await assert.rejects(p, (e) => e.name === 'AbortError');
});
