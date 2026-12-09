#!/usr/bin/env node
/**
 * Validates a stock.csv before building the site.
 * Exits non-zero and prints row-level errors if the file is invalid.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const REQUIRED_COLS = ['medicine_name', 'strength', 'form', 'price_ngn', 'quantity', 'prescription_only'];
const VALID_FORMS = new Set(['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'other']);
const VALID_YN = new Set(['yes', 'no', 'true', 'false', '1', '0']);

export function validateCsv(csvPath) {
  const raw = readFileSync(resolve(csvPath), 'utf-8');
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(Boolean);

  if (lines.length < 2) return { ok: false, errors: ['File is empty or has no data rows'] };

  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const missingCols = REQUIRED_COLS.filter(c => !headers.includes(c));
  if (missingCols.length) return { ok: false, errors: [`Missing required columns: ${missingCols.join(', ')}`] };

  const errors = [];
  const seen = new Set();

  for (let i = 1; i < lines.length; i++) {
    const row = i + 1;
    const vals = parseCsvLine(lines[i]);
    if (vals.length !== headers.length) {
      errors.push(`Row ${row}: column count mismatch (expected ${headers.length}, got ${vals.length})`);
      continue;
    }

    const col = name => vals[headers.indexOf(name)]?.trim() ?? '';

    if (!col('medicine_name')) errors.push(`Row ${row}: medicine_name is required`);

    const price = col('price_ngn');
    if (price && isNaN(Number(price))) errors.push(`Row ${row}: price_ngn is not a number ("${price}")`);
    if (Number(price) < 0) errors.push(`Row ${row}: price_ngn must not be negative`);

    const qty = col('quantity');
    if (qty && (!Number.isInteger(Number(qty)) || Number(qty) < 0)) errors.push(`Row ${row}: quantity must be a non-negative whole number ("${qty}")`);

    const form = col('form').toLowerCase();
    if (form && !VALID_FORMS.has(form)) errors.push(`Row ${row}: form must be one of ${[...VALID_FORMS].join(', ')} (got "${form}")`);

    const rx = col('prescription_only').toLowerCase();
    if (rx && !VALID_YN.has(rx)) errors.push(`Row ${row}: prescription_only must be yes or no (got "${rx}")`);

    const expiry = col('expiry_date');
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) errors.push(`Row ${row}: expiry_date must be YYYY-MM-DD (got "${expiry}")`);

    const key = `${col('medicine_name').toLowerCase()}|${col('strength').toLowerCase()}|${form}`;
    if (seen.has(key)) errors.push(`Row ${row}: duplicate entry for ${col('medicine_name')} ${col('strength')} ${form}`);
    seen.add(key);
  }

  return { ok: errors.length === 0, errors };
}

function parseCsvLine(line) {
  const result = [];
  let cur = '', inQuote = false;
  for (const ch of line) {
    if (ch === '"') { inQuote = !inQuote; continue; }
    if (ch === ',' && !inQuote) { result.push(cur); cur = ''; continue; }
    cur += ch;
  }
  result.push(cur);
  return result;
}

// CLI usage
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const csvPath = process.argv[2];
  if (!csvPath) { console.error('Usage: node validate.js <stock.csv>'); process.exit(1); }
  const { ok, errors } = validateCsv(csvPath);
  if (ok) { console.log('✓ stock.csv is valid'); }
  else { errors.forEach(e => console.error('✗', e)); process.exit(1); }
}
