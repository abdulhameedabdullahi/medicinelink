import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkNumbers } from '../checker/js/lookup.js';
import { checkSchema, validateData } from '../patient-app/runtime/actions.js';
import { registerActions as registerSite } from '../checker/site-actions.js';
import { registerActions as registerBridge } from '../checker/bridge/bridge-actions.js';

const register = {
  snapshot_date: '2025-01-01',
  products: [
    { nafdac_number: 'A1-0001', product_name: 'Alpha', status: 'active' },
    { nafdac_number: 'B2-0002', product_name: 'Beta', status: 'expired' },
  ],
};

function capture(registerActions, name = 'check_registrations') {
  const defs = [];
  registerActions({ register: d => { defs.push(d); } });
  return defs.find(d => d.name === name);
}

const site = capture(registerSite);
const bridge = capture(registerBridge);
const findSite = capture(registerSite, 'find_product');
const findBridge = capture(registerBridge, 'find_product');

test('check_registrations is registered with the designed policy in both files', () => {
  for (const def of [site, bridge]) {
    assert.equal(def.name, 'check_registrations');
    assert.equal(def.effect, 'read');
    assert.equal(def.timeoutMs, 5000);
    // Public register facts: shared with every site, the live patient app included
    // (docs/CALL-US.md). Without it the deployed bridge shares nothing.
    assert.deepEqual(def.callerOrigins, ['*']);
    assert.equal(typeof def.execute, 'function');
  }
  assert.equal(bridge.availability, 'bridge');
  assert.deepEqual(site.inputSchema, bridge.inputSchema);
});

test('find_product is a read shared with every site, with the same schema in both files', () => {
  for (const def of [findSite, findBridge]) {
    assert.equal(def.effect, 'read');
    assert.deepEqual(def.callerOrigins, ['*']);
    assert.doesNotThrow(() => checkSchema(def.inputSchema));
    assert.ok(!JSON.stringify(def.inputSchema).includes('"pattern"'));
  }
  assert.equal(findBridge.availability, 'bridge');
  assert.deepEqual(findSite.inputSchema, findBridge.inputSchema);
  assert.doesNotThrow(() => validateData(findBridge.inputSchema, { query: 'Amlodipine', strength: '5 mg' }));
  assert.throws(() => validateData(findBridge.inputSchema, { query: 'x'.repeat(101) }));
  assert.throws(() => validateData(findBridge.inputSchema, { query: 'a', name: 'Musa' }));
});

test('input schema is accepted by the runtime and has no pattern keyword', () => {
  assert.doesNotThrow(() => checkSchema(bridge.inputSchema));
  assert.ok(!JSON.stringify(bridge.inputSchema).includes('"pattern"'));
  assert.doesNotThrow(() => validateData(bridge.inputSchema, { nafdac_numbers: ['A1-0001'] }));
  assert.doesNotThrow(() => validateData(bridge.inputSchema, { nafdac_numbers: ['x'.repeat(64)] }));
});

test('schema rejects more than 10 entries, entries over 64 chars, and non-strings', () => {
  const s = bridge.inputSchema;
  assert.throws(() => validateData(s, { nafdac_numbers: Array(11).fill('A-1') }));
  assert.throws(() => validateData(s, { nafdac_numbers: ['x'.repeat(65)] }));
  assert.throws(() => validateData(s, { nafdac_numbers: [42] }));
  assert.throws(() => validateData(s, {}));
});

test('empty, whitespace, 17-char, bad-character and HTML entries are skipped; valid ones checked', () => {
  const out = checkNumbers(register, ['', '   ', 'A'.repeat(17), 'A1_0001', '<b>x</b>', 'A1-0001', 'Z9-9999']);
  assert.deepEqual(out, {
    results: [
      { nafdac_number: 'A1-0001', status: 'registered' },
      { nafdac_number: 'Z9-9999', status: 'not_found' },
    ],
    skipped: 5,
  });
});

test('duplicates are removed ignoring case and whitespace', () => {
  const out = checkNumbers(register, ['A1-0001', ' a1-0001 ', 'B2-0002', 'b2-0002']);
  assert.equal(out.results.length, 2);
  assert.equal(out.skipped, 0);
});

test('more than 10 entries are rejected', () => {
  assert.throws(() => checkNumbers(register, Array.from({ length: 11 }, (_, i) => `A-${i}`)), /At most 10/);
});
