// Update stock: a stock list (CSV, or the first sheet of an Excel file) becomes the list
// patients see, checked row by row in this browser first. The same bands as build.js:
// "plenty", "few" (10 or fewer) or "out"; prices exact, as a range, or hidden.

export const REQUIRED = ['medicine_name', 'strength', 'form', 'price_ngn', 'quantity', 'prescription_only'];
export const COLUMNS = ['medicine_name', 'brand', 'strength', 'form', 'pack_size', 'price_ngn', 'quantity', 'nafdac_number', 'prescription_only', 'expiry_date'];
const FORMS = new Set(['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'other']);
const FORM_ALIASES = { tablets: 'tablet', tab: 'tablet', caplet: 'tablet', capsules: 'capsule', cap: 'capsule', ointment: 'cream', gel: 'cream', susp: 'suspension' };
const YN = new Set(['yes', 'no', 'true', 'false', '1', '0', 'y', 'n']);
export const MAX_ROWS = 300;

export function parseCsv(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((v) => String(v).trim() !== ''));
}

const fmt = (n) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export function priceBand(n) {
  if (!n || n <= 0) return null;
  if (n < 1000) return 'Under ₦1,000';
  const lower = Math.floor(n / 1000) * 1000;
  return `₦${fmt(lower)}–${fmt(lower + 1000)}`;
}
export const band = (n) => (n <= 0 ? 'out' : n <= 10 ? 'few' : 'plenty');

/**
 * Rows (first row = column names) → { items, errors, warnings, rows }.
 * errors: [{ row, message }] — a row with an error is left out of the list.
 */
export function rowsToItems(rows, privacy = {}) {
  const errors = []; const warnings = []; const items = []; const seen = new Set();
  if (!rows.length || rows.length < 2) return { items, errors: [{ row: 1, message: 'The file has no medicines. The first row must be the column names, then one row per medicine.' }], warnings };
  const head = rows[0].map((h) => String(h).trim().toLowerCase().replace(/\s+/g, '_'));
  const missing = REQUIRED.filter((c) => !head.includes(c));
  if (missing.length) return { items, errors: [{ row: 1, message: `Missing columns: ${missing.join(', ')}. Use the template.` }], warnings };
  if (rows.length - 1 > MAX_ROWS) return { items, errors: [{ row: 1, message: `At most ${MAX_ROWS} medicines in one list.` }], warnings };
  rows.slice(1).forEach((v, i) => {
    const row = i + 2;
    const col = (n) => String(v[head.indexOf(n)] ?? '').trim();
    const rowErrors = [];
    const name = col('medicine_name');
    const qtyRaw = col('quantity'); const qty = Number(qtyRaw);
    const priceRaw = col('price_ngn').replace(/[₦,\s]/g, ''); const price = Number(priceRaw);
    let form = col('form').toLowerCase(); form = FORM_ALIASES[form] || form;
    const rx = col('prescription_only').toLowerCase();
    if (!name) rowErrors.push('medicine name is empty');
    else if (/[<>{}"`]/.test(name)) rowErrors.push('medicine name has < > { } or quotes');
    if (qtyRaw === '' || !Number.isInteger(qty) || qty < 0) rowErrors.push('quantity must be a whole number (0 if out of stock)');
    if (priceRaw && (!Number.isFinite(price) || price < 0)) rowErrors.push('price must be a number of naira');
    if (!FORMS.has(form)) rowErrors.push(`form must be one of ${[...FORMS].join(', ')}`);
    if (rx && !YN.has(rx)) rowErrors.push('prescription_only must be yes or no');
    const nafdac = col('nafdac_number');
    if (nafdac && !/^[A-Za-z0-9-]{2,16}$/.test(nafdac)) rowErrors.push('NAFDAC number looks wrong');
    const expiry = col('expiry_date');
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) rowErrors.push('expiry date must be YYYY-MM-DD');
    const key = `${name.toLowerCase()}|${col('strength').toLowerCase()}|${form}|${col('brand').toLowerCase()}`;
    if (name && seen.has(key)) rowErrors.push(`${name} ${col('strength')} is listed twice`);
    seen.add(key);
    if (rowErrors.length) { errors.push({ row, message: `${name || 'Row'}: ${rowErrors.join('; ')}.` }); return; }
    if (expiry && Date.parse(expiry) < Date.now()) warnings.push({ row, message: `${name} ${col('strength')}: expiry date has passed.` });
    const item = {
      medicine_name: name, strength: col('strength'), form, availability: band(qty), prescription_only: ['yes', 'true', '1', 'y'].includes(rx),
    };
    for (const k of ['brand', 'pack_size']) if (col(k)) item[k] = col(k);
    if (nafdac) item.nafdac_number = nafdac;
    if (expiry) item.expiry_date = expiry;
    if (privacy.show_price === 'hidden') item.price_policy = 'hidden';
    else if (privacy.show_price === 'range') { const b = priceBand(price); if (b) item.price_range = b; item.price_policy = 'range'; }
    else if (price > 0) item.price_ngn = Math.round(price);
    if (privacy.show_quantity === true) item.quantity = qty;
    items.push(item);
  });
  return { items, errors, warnings };
}

/** CSV text → { items, errors, warnings }. */
export function csvToItems(text, privacy = {}) {
  return rowsToItems(parseCsv(text), privacy);
}

/** The current list as CSV (quantity only where it is known: fill in the rest). */
export function itemsToCsv(items) {
  const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = items.map((i) => [i.medicine_name, i.brand, i.strength, i.form, i.pack_size, i.price_ngn, i.quantity ?? '', i.nafdac_number, i.prescription_only ? 'yes' : 'no', i.expiry_date]);
  return [COLUMNS, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
