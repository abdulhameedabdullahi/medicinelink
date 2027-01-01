// What a pharmacist publishes from their dashboard: the stock list (Update stock) and the
// listing details (My listing). Kept in KV with no expiry, so the pharmacy's own agent and
// MedicineLink read the latest list. Kept out of index.js because a Worker's entry module
// may export only its handler.
//
// Routes (JSON). Reads are public to MedicineLink's own sites; writes need the pharmacy's
// PIN (X-ML-Pin) and must come from the pharmacy's own site.
//   GET    /api/pharmacies/:pid/stock     { ok, stock } (stock null when nothing is published)
//   PUT    /api/pharmacies/:pid/stock     { privacy, items } → stored with last_updated = now
//   DELETE /api/pharmacies/:pid/stock     back to the site's built-in demo stock
//   GET    /api/pharmacies/:pid/listing   { ok, listing } (listing null when nothing is published)
//   PUT    /api/pharmacies/:pid/listing   { hours, phone, whatsapp, accent }
//   DELETE /api/pharmacies/:pid/listing
//
// Every field is checked against a fixed shape; unknown fields are refused. Nothing here
// holds a patient's details.

export const MAX_STOCK_BYTES = 200 * 1024;
export const MAX_ITEMS = 400;
const FORMS = new Set(['tablet', 'capsule', 'syrup', 'suspension', 'injection', 'cream', 'other']);
const AVAIL = new Set(['plenty', 'few', 'out']);
const TEXT_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,%()+\/'’&:-]{0,99}$/u;
const NAFDAC_RE = /^[A-Za-z0-9-]{2,16}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RANGE_RE = /^(?:Under ₦[\d,]{1,9}|₦[\d,]{1,9}–[\d,]{1,9})$/;
const HOURS_RE = /^(?:closed|24 hours|\d{2}:\d{2}–\d{2}:\d{2})$/;
const PHONE_RE = /^\+?[0-9 ]{8,20}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;

const isText = (v, max = 100) => typeof v === 'string' && v.trim().length <= max && TEXT_RE.test(v.trim());

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrastWithWhite = (hex) => 1.05 / (luminance(hex) + 0.05);

/** Check a published stock list. Returns { value } or { error }. */
export function validateStock(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Body must be a JSON object.' };
  for (const k of Object.keys(body)) if (!['privacy', 'items'].includes(k)) return { error: `Unexpected field: ${String(k).slice(0, 40)}` };
  const p = body.privacy || {};
  if (typeof p !== 'object' || Array.isArray(p)) return { error: 'privacy must be an object.' };
  for (const k of Object.keys(p)) if (!['show_quantity', 'show_price', 'listing'].includes(k)) return { error: `Unexpected privacy field: ${String(k).slice(0, 40)}` };
  const privacy = {
    show_quantity: p.show_quantity === true,
    show_price: ['exact', 'range', 'hidden'].includes(p.show_price) ? p.show_price : 'exact',
    listing: p.listing === 'categories' ? 'categories' : 'full',
  };
  if (!Array.isArray(body.items) || body.items.length === 0) return { error: 'items must be a non-empty list.' };
  if (body.items.length > MAX_ITEMS) return { error: `At most ${MAX_ITEMS} medicines.` };
  const allowed = new Set(['medicine_name', 'brand', 'strength', 'form', 'pack_size', 'price_ngn', 'price_range', 'price_policy', 'availability', 'quantity', 'prescription_only', 'nafdac_number', 'expiry_date']);
  const items = [];
  const seen = new Set();
  for (const [i, it] of body.items.entries()) {
    const row = `Medicine ${i + 1}`;
    if (!it || typeof it !== 'object' || Array.isArray(it)) return { error: `${row}: must be an object.` };
    for (const k of Object.keys(it)) if (!allowed.has(k)) return { error: `${row}: unexpected field ${String(k).slice(0, 40)}.` };
    if (!isText(it.medicine_name, 80)) return { error: `${row}: medicine name is missing or has unusual characters.` };
    if (it.strength !== undefined && it.strength !== '' && !isText(it.strength, 40)) return { error: `${row}: strength is not valid.` };
    if (!FORMS.has(it.form)) return { error: `${row}: form must be one of ${[...FORMS].join(', ')}.` };
    if (!AVAIL.has(it.availability)) return { error: `${row}: availability must be plenty, few or out.` };
    const out = { medicine_name: it.medicine_name.trim(), strength: String(it.strength || '').trim(), form: it.form, availability: it.availability, prescription_only: it.prescription_only === true };
    if (it.brand) { if (!isText(it.brand, 60)) return { error: `${row}: brand is not valid.` }; out.brand = it.brand.trim(); }
    if (it.pack_size) { if (!isText(it.pack_size, 40)) return { error: `${row}: pack size is not valid.` }; out.pack_size = it.pack_size.trim(); }
    if (it.nafdac_number) { if (!NAFDAC_RE.test(it.nafdac_number)) return { error: `${row}: NAFDAC number is not valid.` }; out.nafdac_number = it.nafdac_number; }
    if (it.expiry_date) { if (!DATE_RE.test(it.expiry_date)) return { error: `${row}: expiry date must be YYYY-MM-DD.` }; out.expiry_date = it.expiry_date; }
    // Price, as the privacy setting says: exact (a number), a range band, or hidden.
    if (privacy.show_price === 'exact' && it.price_ngn !== undefined && it.price_ngn !== null) {
      if (!Number.isFinite(it.price_ngn) || it.price_ngn <= 0 || it.price_ngn > 10_000_000) return { error: `${row}: price must be a number of naira.` };
      out.price_ngn = Math.round(it.price_ngn);
    }
    if (privacy.show_price === 'range') {
      if (it.price_range !== undefined && !RANGE_RE.test(String(it.price_range))) return { error: `${row}: price range is not valid.` };
      if (it.price_range) out.price_range = it.price_range;
      out.price_policy = 'range';
    }
    if (privacy.show_price === 'hidden') out.price_policy = 'hidden';
    // Exact quantities only when the pharmacy chose to show them.
    if (privacy.show_quantity && it.quantity !== undefined) {
      if (!Number.isInteger(it.quantity) || it.quantity < 0 || it.quantity > 100000) return { error: `${row}: quantity must be a whole number.` };
      out.quantity = it.quantity;
    }
    const key = `${out.medicine_name.toLowerCase()}|${out.strength.toLowerCase()}|${out.form}|${String(out.brand || '').toLowerCase()}`;
    if (seen.has(key)) return { error: `${row}: ${out.medicine_name} ${out.strength} is listed twice.` };
    seen.add(key);
    items.push(out);
  }
  return { value: { privacy, items } };
}

/** Check published listing details. Returns { value } or { error }. */
export function validateListing(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Body must be a JSON object.' };
  for (const k of Object.keys(body)) if (!['hours', 'phone', 'whatsapp', 'accent', 'open_24h'].includes(k)) return { error: `Unexpected field: ${String(k).slice(0, 40)}` };
  const out = {};
  if (body.hours !== undefined) {
    const h = body.hours;
    if (!h || typeof h !== 'object' || Array.isArray(h)) return { error: 'hours must be an object.' };
    for (const k of Object.keys(h)) if (!['mon-sat', 'sun'].includes(k)) return { error: 'hours has mon-sat and sun only.' };
    for (const k of ['mon-sat', 'sun']) if (!HOURS_RE.test(String(h[k] ?? ''))) return { error: `Opening hours (${k}) must look like 08:00–20:00, "24 hours" or "closed".` };
    out.hours = { 'mon-sat': h['mon-sat'], sun: h.sun };
  }
  if (body.open_24h !== undefined) out.open_24h = body.open_24h === true;
  for (const k of ['phone', 'whatsapp']) {
    if (body[k] === undefined) continue;
    if (typeof body[k] !== 'string' || !PHONE_RE.test(body[k])) return { error: `${k === 'phone' ? 'Phone' : 'WhatsApp'} number is not valid.` };
    out[k] = body[k].trim();
  }
  if (body.accent !== undefined) {
    if (typeof body.accent !== 'string' || !HEX_RE.test(body.accent)) return { error: 'Colour must be like #177A3E.' };
    if (contrastWithWhite(body.accent) < 4.5) return { error: 'That colour is too light for white text. Choose a darker one.' };
    out.accent = body.accent.toUpperCase();
  }
  if (!Object.keys(out).length) return { error: 'Nothing to change.' };
  return { value: out };
}

/**
 * Handle /api/pharmacies/:pid/(stock|listing). `deps` are holds.js's helpers (json, fail,
 * PIN check, origin check), so both services answer the same way.
 */
export async function handlePublished(request, env, { origin, path, now, ip, json, fail, checkPin, pinFailure, isPharmacyOrigin, knownPharmacy }) {
  const m = path.match(/^\/api\/pharmacies\/([^/]+)\/(stock|listing)$/);
  if (!m) return null;
  const [, pid, what] = m;
  if (!knownPharmacy(pid)) return fail(origin, 404, 'not_found', 'Unknown pharmacy.');
  const key = `${what}:${pid}`;

  if (request.method === 'GET') {
    const raw = await env.RL_KV.get(key);
    // Nothing published is a normal answer (200, null), not an error: the site's own file is used.
    if (!raw) return json(origin, 200, { ok: true, [what]: null, published: false });
    let value;
    try { value = JSON.parse(raw); } catch { return json(origin, 200, { ok: true, [what]: null, published: false }); }
    return json(origin, 200, { ok: true, [what]: value });
  }

  if (request.method !== 'PUT' && request.method !== 'DELETE') return fail(origin, 405, 'method', 'Use GET, PUT or DELETE.');
  if (!isPharmacyOrigin(origin, pid)) return fail(origin, 403, 'wrong_origin', 'Publish from the pharmacy\'s own site.');
  const pin = await checkPin(env, request, pid, ip, now);
  if (pin !== 'ok') return pinFailure(origin, pin);

  if (request.method === 'DELETE') {
    await env.RL_KV.delete(key);
    return json(origin, 200, { ok: true, reset: true });
  }

  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return fail(origin, 400, 'invalid', 'Send JSON.');
  const raw = await request.text();
  if (raw.length > MAX_STOCK_BYTES) return fail(origin, 413, 'invalid', 'That list is too large (over 200 KB).');
  let body;
  try { body = JSON.parse(raw); } catch { return fail(origin, 400, 'invalid', 'Body is not valid JSON.'); }
  const { value, error } = what === 'stock' ? validateStock(body) : validateListing(body);
  if (error) return fail(origin, 400, 'invalid', error);
  const stored = what === 'stock'
    ? { pharmacy_id: pid, last_updated: new Date(now).toISOString(), privacy: value.privacy, items: value.items }
    : { ...value, updated_at: new Date(now).toISOString() };
  await env.RL_KV.put(key, JSON.stringify(stored));
  console.log(`${what} published`); // no pharmacy data in logs
  return json(origin, 200, { ok: true, [what]: stored });
}
