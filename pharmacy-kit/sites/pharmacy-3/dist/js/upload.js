// "Upload your stock list": a CSV from the pharmacy's own computer becomes stock.json,
// in this browser only. Nothing is uploaded anywhere: the pharmacist downloads the file
// and replaces stock.json on their own site (the same bands as build.js).

const REQUIRED = ['medicine_name', 'strength', 'form', 'price_ngn', 'quantity', 'prescription_only'];
const FORMS = new Set(['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'other']);
const YN = new Set(['yes', 'no', 'true', 'false', '1', '0']);

function parseLine(line) {
  const out = []; let cur = ''; let q = false;
  for (const ch of line) {
    if (ch === '"') { q = !q; continue; }
    if (ch === ',' && !q) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}
const band = (n) => (n <= 0 ? 'out' : n <= 10 ? 'few' : 'plenty');

/** CSV text → { items, errors }. Same rules as pharmacy-kit/validate.js. */
export function csvToItems(text, privacy = {}) {
  const lines = String(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter((l) => l.trim());
  if (lines.length < 2) return { items: [], errors: ['The file has no rows. The first row must be the column names.'] };
  const head = parseLine(lines[0]).map((h) => h.trim().toLowerCase());
  const missing = REQUIRED.filter((c) => !head.includes(c));
  if (missing.length) return { items: [], errors: [`Missing columns: ${missing.join(', ')}`] };
  const errors = []; const items = []; const seen = new Set();
  lines.slice(1).forEach((line, i) => {
    const row = i + 2; const v = parseLine(line);
    const col = (n) => (v[head.indexOf(n)] ?? '').trim();
    if (v.length !== head.length) { errors.push(`Row ${row}: expected ${head.length} columns, found ${v.length}.`); return; }
    const name = col('medicine_name'); const qty = Number(col('quantity')); const price = Number(col('price_ngn'));
    const form = col('form').toLowerCase(); const rx = col('prescription_only').toLowerCase();
    if (!name) errors.push(`Row ${row}: medicine_name is empty.`);
    if (!Number.isInteger(qty) || qty < 0) errors.push(`Row ${row}: quantity must be a whole number.`);
    if (col('price_ngn') && (!Number.isFinite(price) || price < 0)) errors.push(`Row ${row}: price_ngn must be a number.`);
    if (form && !FORMS.has(form)) errors.push(`Row ${row}: form must be one of ${[...FORMS].join(', ')}.`);
    if (rx && !YN.has(rx)) errors.push(`Row ${row}: prescription_only must be yes or no.`);
    const key = `${name.toLowerCase()}|${col('strength').toLowerCase()}|${form}`;
    if (seen.has(key)) errors.push(`Row ${row}: ${name} ${col('strength')} is listed twice.`);
    seen.add(key);
    const item = {
      medicine_name: name, brand: col('brand') || undefined, strength: col('strength'), form,
      pack_size: col('pack_size') || undefined, price_ngn: price || undefined, availability: band(qty),
      prescription_only: ['yes', 'true', '1'].includes(rx), nafdac_number: col('nafdac_number') || undefined,
      expiry_date: col('expiry_date') || undefined,
    };
    if (privacy.show_price === 'hidden') { delete item.price_ngn; item.price_policy = 'hidden'; }
    items.push(item);
  });
  return { items, errors };
}
