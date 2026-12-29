// scripts/import-register.mjs and shared/brand/register-wording.js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { parseCsv, rowsFromJson, detectColumns, parseDate, buildRegister, deriveStatus, isPlaceholderNumber, SOURCE } from '../scripts/import-register.mjs';
import { registerStatusLabel, registerSourceLine, isRealRegister } from '../shared/brand/register-wording.js';

const CSV = '\uFEFFNAFDAC Reg. No;Product Name;Generic Name;Strength;Dosage Form;Applicant;Expiry Date\r\n'
  + 'A4-1001;"Alpha, Tabs";Amlodipine;5 mg;Tablet;Fictional Co;31/12/2028\r\n'
  + 'a4–1002 ;Beta Caps;Amoxicillin;500 mg;Capsule;Fictional Co;15-Mar-2025\r\n'
  + ';No Number;X;;;;\r\n'
  + 'A4-1001;Alpha Tabs (renewed);Amlodipine;5 mg;Tablet;Fictional Co;2030-01-31\r\n';

test('CSV: delimiter, quotes, BOM and CRLF', () => {
  const rows = parseCsv(CSV);
  assert.equal(rows.length, 4);
  assert.equal(rows[0]['Product Name'], 'Alpha, Tabs');
  assert.equal(rows[0]['NAFDAC Reg. No'], 'A4-1001');
});

test('JSON: finds the rows array', () => {
  assert.equal(rowsFromJson([{ a: 1 }]).length, 1);
  assert.equal(rowsFromJson({ data: [{ a: 1 }, { a: 2 }] }).length, 2);
  assert.equal(rowsFromJson({ meta: {}, whatever: [{ a: 1 }] }).length, 1);
});

test('columns are detected by header name; missing fields are left out', () => {
  const c = detectColumns(['NAFDAC Reg. No', 'Product Name', 'Generic Name', 'Applicant']);
  assert.deepEqual(c, { nafdac_number: 'NAFDAC Reg. No', product_name: 'Product Name', active_ingredient: 'Generic Name', holder: 'Applicant' });
});

test('dates: ISO, day-first, month names; nonsense is null', () => {
  assert.equal(parseDate('2028-12-31'), '2028-12-31');
  assert.equal(parseDate('31/12/2028'), '2028-12-31');
  assert.equal(parseDate('15-Mar-2025'), '2025-03-15');
  assert.equal(parseDate('March 5, 2027'), '2027-03-05');
  assert.equal(parseDate('31/02/2028'), null);
  assert.equal(parseDate('soon'), null);
});

test('status: from the export, or expiry before the snapshot', () => {
  assert.equal(deriveStatus('Expired', null, '2026-12-20'), 'expired');
  assert.equal(deriveStatus('', '2025-01-01', '2026-12-20'), 'expired');
  assert.equal(deriveStatus('Active', '2029-01-01', '2026-12-20'), 'active');
});

test('buildRegister: real source, sample false, dedupe keeps the later expiry, skips no-number rows', () => {
  const { register, skipped } = buildRegister(parseCsv(CSV), { snapshotDate: '2026-12-20', sourceFile: 'x.csv' });
  assert.equal(register.source, SOURCE);
  assert.equal(register.sample, false);
  assert.equal(register.snapshot_date, '2026-12-20');
  assert.equal(register.count, 2);
  assert.deepEqual(skipped, { no_number: 1, bad_number: 0, placeholder: 0, duplicate: 1 });
  const a = register.products.find((p) => p.nafdac_number === 'A4-1001');
  assert.equal(a.expiry, '2030-01-31');
  const b = register.products.find((p) => p.nafdac_number === 'A4-1002');
  assert.equal(b.status, 'expired');
  assert.equal(b.form, 'Capsule');
  assert.ok(!('status_raw' in b), 'no status column, so no invented raw status');
});

test('buildRegister refuses a missing or invalid snapshot date and a file without numbers', () => {
  assert.throws(() => buildRegister([{ 'Reg No': 'A4-1' }], { snapshotDate: '' }), /snapshot-date/);
  assert.throws(() => buildRegister([{ 'Reg No': 'A4-1' }], { snapshotDate: '2026-02-30' }), /snapshot-date/);
  assert.throws(() => buildRegister([{ Name: 'x' }], { snapshotDate: '2026-12-20' }), /registration-number column/);
});

test('CLI --dry-run reads a JSON file and writes nothing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-import-'));
  const file = path.join(dir, 'export.json');
  fs.writeFileSync(file, JSON.stringify({ data: [{ 'NAFDAC No': 'B4-0001', 'Brand Name': 'Gamma' }] }));
  const out = execFileSync(process.execPath, ['scripts/import-register.mjs', file, '--snapshot-date', '2026-12-20', '--dry-run'], { encoding: 'utf8' });
  assert.match(out, /Kept 1 products/);
  assert.match(out, /Dry run: nothing written/);
});

test('wording: real register names NAFDAC and the snapshot date; sample never does', () => {
  const real = { sample: false, snapshot_date: '2026-12-20' };
  assert.ok(isRealRegister(real));
  assert.equal(registerStatusLabel(real, 'registered'), 'On the NAFDAC register (snapshot 20 Dec 2026)');
  assert.match(registerSourceLine(real), /Drug Check/);
  const sample = { sample: true, snapshot_date: null };
  assert.equal(registerStatusLabel(real, 'not_found'), 'Not found on the register');
  for (const s of ['registered', 'expired', 'not_found', 'ambiguous']) {
    assert.doesNotMatch(registerStatusLabel(sample, s), /NAFDAC/);
    assert.match(registerStatusLabel(sample, s), /^Sample register/);
  }
  for (const m of [real, sample]) {
    for (const s of ['registered', 'expired', 'not_found', 'ambiguous', 'x']) {
      assert.doesNotMatch(registerStatusLabel(m, s), /verified|genuine/i);
    }
  }
});

test('placeholder numbers such as 00-0000 ("no NRN") are skipped, not imported', () => {
  assert.equal(isPlaceholderNumber('00-0000'), true);
  assert.equal(isPlaceholderNumber('0000'), true);
  assert.equal(isPlaceholderNumber('04-8186'), false);
  assert.equal(isPlaceholderNumber('A4-0000'), false);
  const { register, skipped } = buildRegister([
    { 'NAFDAC Reg No': '00-0000', 'Product Name': 'Thigh Support (no NRN)' },
    { 'NAFDAC Reg No': 'A4-1001', 'Product Name': 'Alpha Tabs' },
  ], { snapshotDate: '2026-07-16' });
  assert.equal(skipped.placeholder, 1);
  assert.deepEqual(register.products.map((p) => p.nafdac_number), ['A4-1001']);
});
