import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookupProduct, checkNumbers } from '../checker/js/lookup.js';

const fixture = {
  snapshot_date: '2025-01-01',
  products: [
    { nafdac_number: 'A1-0001', product_name: 'Alpha', status: 'active' },
    { nafdac_number: 'B2-0002', product_name: 'Beta', status: 'expired', expiry: '2020-01-01' },
    { nafdac_number: 'C3-0003', product_name: 'Gamma One', status: 'active' },
    { nafdac_number: 'C3-0003', product_name: 'Gamma Two', status: 'active' },
  ],
};

test('lookupProduct returns the four statuses on a fixture register', () => {
  const status = n => lookupProduct(fixture, { nafdac_number: n }).status;
  assert.equal(status('A1-0001'), 'registered');
  assert.equal(status('b2-0002'), 'expired');
  assert.equal(status('C3-0003'), 'ambiguous');
  assert.equal(status('Z9-9999'), 'not_found');
});

test('lookupProduct reports an unloaded register', () => {
  assert.equal(lookupProduct(null, { nafdac_number: 'A1-0001' }).status, 'error');
});

test('page path and checkNumbers agree for every register number and a missing one', () => {
  const register = JSON.parse(readFileSync(new URL('../checker/data/register.json', import.meta.url), 'utf8'));
  const numbers = [...new Set(register.products.map(p => p.nafdac_number)), 'ZZ-0000-NOPE'];
  assert.ok(numbers.length > 1);
  for (const n of numbers) {
    const page = lookupProduct(register, { nafdac_number: n }).status;
    const action = checkNumbers(register, [n]);
    assert.equal(action.results[0].status, page, n);
    assert.equal(action.results[0].nafdac_number, n);
  }
  assert.equal(checkNumbers(register, ['ZZ-0000-NOPE']).results[0].status, 'not_found');
});

test('checkNumbers skips invalid entries, dedupes, and keeps valid ones', () => {
  const out = checkNumbers(fixture, [
    ' A1-0001 ', 'a1-0001', '', '   ', 'A'.repeat(17), '<img src=x>', 42, 'B2-0002',
  ]);
  assert.deepEqual(out, {
    results: [
      { nafdac_number: 'A1-0001', status: 'registered' },
      { nafdac_number: 'B2-0002', status: 'expired' },
    ],
    skipped: 5,
  });
});

test('checkNumbers throws for more than 10 entries', () => {
  const eleven = Array.from({ length: 11 }, (_, i) => `A-${i}`);
  assert.throws(() => checkNumbers(fixture, eleven), /At most 10 NAFDAC numbers per call/);
  assert.equal(checkNumbers(fixture, eleven.slice(0, 10)).results.length, 10);
});
