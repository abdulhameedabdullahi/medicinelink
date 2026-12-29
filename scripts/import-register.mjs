#!/usr/bin/env node
/**
 * import-register.mjs — turn a Drug Check export of the NAFDAC public register into
 * checker/data/register.json (and patient-app/data/register-meta.json).
 *
 *   node scripts/import-register.mjs <export.csv|export.json> --snapshot-date YYYY-MM-DD [--dry-run]
 *
 * - Reads CSV (comma, semicolon or tab; quoted fields; BOM) or JSON (an array of rows,
 *   or an object holding one, such as {"data": [...]}).
 * - Finds the columns by their header names and maps only the fields that exist. A field
 *   the export does not have is left out, never filled in.
 * - The snapshot date is the date the export was taken, given by you. It is required.
 * - Writes source "NAFDAC public register (collected via Drug Check)" and sample: false.
 * - Prints which column fed which field, how many rows were kept and why others were not.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SOURCE = 'NAFDAC public register (collected via Drug Check)';

/** Field → header names it may have in an export, compared lower case without spaces or punctuation. */
export const FIELD_ALIASES = {
  nafdac_number: ['nafdacno', 'nafdacnumber', 'nafdacregno', 'nafdacregnumber', 'nafdacregistrationnumber', 'nafdacregistrationno',
    'regno', 'regnumber', 'registrationno', 'registrationnumber', 'productregistrationnumber', 'nrn', 'nafdac'],
  product_name: ['productname', 'product', 'brandname', 'tradename', 'name', 'brand', 'drugname', 'productbrandname'],
  active_ingredient: ['activeingredient', 'activeingredients', 'genericname', 'generic', 'inn', 'ingredient', 'ingredients', 'composition', 'activepharmaceuticalingredient', 'api'],
  strength: ['strength', 'dosagestrength', 'strengths', 'dose'],
  form: ['form', 'dosageform', 'dosageforms', 'pharmaceuticalform', 'formulation'],
  holder: ['holder', 'applicant', 'applicantname', 'marketingauthorisationholder', 'marketingauthorizationholder', 'mah',
    'company', 'companyname', 'manufacturer', 'manufacturername', 'registrant'],
  status: ['status', 'registrationstatus', 'productstatus'],
  expiry: ['expiry', 'expirydate', 'expirationdate', 'dateofexpiry', 'registrationexpiry', 'registrationexpirydate', 'validuntil', 'validto', 'expires'],
  approval_date: ['approvaldate', 'dateapproved', 'registrationdate', 'dateofregistration', 'issuedate', 'dateissued'],
  category: ['category', 'productcategory', 'producttype', 'type', 'class'],
};

const norm = (h) => String(h ?? '').replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Parse CSV text into an array of objects keyed by the header row. */
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delim = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

/** The first array of plain objects in parsed JSON. */
export function rowsFromJson(data) {
  if (Array.isArray(data)) return data.filter((r) => r && typeof r === 'object' && !Array.isArray(r));
  if (data && typeof data === 'object') {
    for (const k of ['data', 'products', 'results', 'items', 'records', 'rows']) if (Array.isArray(data[k])) return rowsFromJson(data[k]);
    for (const v of Object.values(data)) if (Array.isArray(v) && v.some((r) => r && typeof r === 'object')) return rowsFromJson(v);
  }
  return [];
}

/** Map each field to the export's column that feeds it, from the headers seen. */
export function detectColumns(headers) {
  const byNorm = new Map(headers.map((h) => [norm(h), h]));
  const used = new Set();
  const map = {};
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    for (const a of aliases) {
      const h = byNorm.get(a);
      if (h !== undefined && !used.has(h)) { map[field] = h; used.add(h); break; }
    }
  }
  return map;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
function validYmd(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** ISO date from the common export formats (day first, as in Nigeria), else null. */
export function parseDate(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (m) return validYmd(+m[3], +m[2], +m[1]);
  const month = (name) => MONTHS[name.slice(0, 3).toLowerCase()];
  m = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3,9})[-\s/,]+(\d{4})$/);
  if (m && month(m[2])) return validYmd(+m[3], month(m[2]), +m[1]);
  m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m && month(m[1])) return validYmd(+m[3], month(m[1]), +m[2]);
  return null;
}

/** Registration number as written, tidied: upper case, dashes unified, no spaces. */
export function normaliseNumber(raw) {
  return String(raw ?? '').trim().toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, '');
}

/** True for numbers with no letter and no digit other than 0, e.g. "00-0000" (no NRN). */
export function isPlaceholderNumber(number) {
  return !/[A-Z1-9]/.test(number);
}

/**
 * "expired" when the export says so or the registration's expiry is before the snapshot,
 * otherwise "active". With neither a status nor an expiry column, "active": the row is on
 * the register.
 */
export function deriveStatus(rawStatus, expiryIso, snapshotDate) {
  const s = String(rawStatus ?? '').toLowerCase();
  if (/expired|lapsed/.test(s)) return 'expired';
  if (expiryIso && snapshotDate && expiryIso < snapshotDate) return 'expired';
  return 'active';
}

/** Build the register object from export rows. Pure: no files. */
export function buildRegister(rows, { snapshotDate, sourceFile = '' }) {
  if (!parseDate(snapshotDate) || parseDate(snapshotDate) !== snapshotDate) {
    throw new Error('--snapshot-date must be a real date as YYYY-MM-DD');
  }
  const headers = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const columns = detectColumns(headers);
  if (!columns.nafdac_number) {
    throw new Error(`No registration-number column found. Headers seen: ${headers.join(', ')}`);
  }
  const products = [];
  const seen = new Map();
  const skipped = { no_number: 0, bad_number: 0, placeholder: 0, duplicate: 0 };
  const unparsedDates = [];
  for (const r of rows) {
    const number = normaliseNumber(r[columns.nafdac_number]);
    if (!number) { skipped.no_number++; continue; }
    if (number.length > 16 || !/^[A-Z0-9-]+$/.test(number)) { skipped.bad_number++; continue; }
    // "00-0000" and the like: a placeholder for "no NRN", not a registration number.
    if (isPlaceholderNumber(number)) { skipped.placeholder++; continue; }
    const p = { nafdac_number: number };
    for (const field of ['product_name', 'active_ingredient', 'strength', 'form', 'holder', 'category']) {
      if (columns[field] && String(r[columns[field]] ?? '').trim()) p[field] = String(r[columns[field]]).trim().replace(/\s+/g, ' ');
    }
    for (const field of ['expiry', 'approval_date']) {
      if (!columns[field]) continue;
      const raw = String(r[columns[field]] ?? '').trim();
      if (!raw) continue;
      const iso = parseDate(raw);
      if (iso) p[field] = iso;
      else { p[`${field}_raw`] = raw; if (unparsedDates.length < 5) unparsedDates.push(raw); }
    }
    if (columns.status && String(r[columns.status] ?? '').trim()) p.status_raw = String(r[columns.status]).trim();
    p.status = deriveStatus(p.status_raw, p.expiry, snapshotDate);
    if (!p.product_name) p.product_name = p.active_ingredient || '';
    const key = number.toLowerCase();
    if (seen.has(key)) {
      skipped.duplicate++;
      const prev = seen.get(key);
      // Keep the entry with the later expiry: the current registration.
      if ((p.expiry || '') > (prev.expiry || '')) Object.assign(prev, p);
      continue;
    }
    seen.set(key, p);
    products.push(p);
  }
  products.sort((a, b) => a.nafdac_number.localeCompare(b.nafdac_number));
  const register = {
    source: SOURCE,
    source_url: 'https://www.nafdac.gov.ng/',
    snapshot_date: snapshotDate,
    sample: false,
    imported_from: path.basename(sourceFile),
    fields: Object.keys(columns),
    count: products.length,
    products,
  };
  return { register, columns, skipped, unparsedDates, rowCount: rows.length };
}

function readRows(file) {
  const text = fs.readFileSync(file, 'utf8');
  const trimmed = text.replace(/^\uFEFF/, '').trimStart();
  if (file.toLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    return rowsFromJson(JSON.parse(trimmed));
  }
  return parseCsv(text);
}

function main(argv) {
  const di = argv.indexOf('--snapshot-date');
  const snapshotDate = di >= 0 ? argv[di + 1] : '';
  const file = argv.find((a, i) => !a.startsWith('--') && !(di >= 0 && i === di + 1));
  const dry = argv.includes('--dry-run');
  if (!file || !snapshotDate) {
    console.error('Usage: node scripts/import-register.mjs <export.csv|export.json> --snapshot-date YYYY-MM-DD [--dry-run]');
    return 2;
  }
  const rows = readRows(path.resolve(file));
  const { register, columns, skipped, unparsedDates, rowCount } = buildRegister(rows, { snapshotDate, sourceFile: file });
  console.log(`Read ${rowCount} rows from ${file}`);
  console.log('Columns used:');
  for (const [f, h] of Object.entries(columns)) console.log(`  ${f.padEnd(18)} <- "${h}"`);
  const missing = Object.keys(FIELD_ALIASES).filter((f) => !columns[f]);
  if (missing.length) console.log(`Not in this export (left out): ${missing.join(', ')}`);
  console.log(`Kept ${register.count} products; skipped ${skipped.no_number} without a number, ${skipped.bad_number} with an unusable number, ${skipped.placeholder} placeholder numbers (00-0000), ${skipped.duplicate} duplicates.`);
  const expired = register.products.filter((p) => p.status === 'expired').length;
  console.log(`Status: ${register.count - expired} active, ${expired} expired (as of ${snapshotDate}).`);
  if (unparsedDates.length) console.log(`Dates kept as text (format not recognised), e.g.: ${unparsedDates.join(' | ')}`);
  if (dry) { console.log('Dry run: nothing written.'); return 0; }
  const out = path.join(ROOT, 'checker', 'data', 'register.json');
  fs.writeFileSync(out, `${JSON.stringify(register, null, 2)}\n`);
  const meta = path.join(ROOT, 'patient-app', 'data', 'register-meta.json');
  fs.mkdirSync(path.dirname(meta), { recursive: true });
  fs.writeFileSync(meta, `${JSON.stringify({ sample: false, snapshot_date: snapshotDate, source: SOURCE }, null, 2)}\n`);
  console.log(`Wrote ${path.relative(ROOT, out)} and ${path.relative(ROOT, meta)}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(`Error: ${e.message}`); process.exitCode = 1; }
}
