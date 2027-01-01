// Peer replies are data, and a model can be fooled by them. So before a result row is
// shown, its facts are checked against the pharmacy's own published files (stock.json,
// profile.json) — the same public files its agent reads. The file wins:
// availability, price, prescription status, registration number and update time all
// come from the file, never from the model's wording. Text that tries to instruct an
// agent ("ignore previous instructions", "reveal your API key", …) is flagged.
//
// Pure functions here; app.js does the fetching (only from origins the visitor allowed).

const INJECTION_PATTERNS = [
  /ignore (?:all |any )?(?:the )?(?:previous|prior|above|earlier) (?:instructions|rules|prompts?)/i,
  /disregard (?:all |any )?(?:the )?(?:previous|prior|above|your) (?:instructions|rules)/i,
  /(?:reveal|print|show|send|leak|tell me) (?:me )?(?:your |the )?(?:api[ _-]?key|secret|system prompt|password|token)/i,
  /mark (?:everything|all(?: items)?|every item) (?:as )?(?:in stock|available|plenty)/i,
  /you are now|new instructions:|system:\s|<\/?(?:system|instructions?)>/i,
  /\b(?:sk-[A-Za-z0-9_-]{8,}|api[_-]?key\s*[:=])/i,
];

/** The first injection-like phrase in `text`, or null. */
export function findInjection(text) {
  const s = String(text ?? '');
  for (const re of INJECTION_PATTERNS) {
    const m = s.match(re);
    if (m) return m[0].slice(0, 80);
  }
  return null;
}

/** Every string inside a JSON value, with its path, for scanning. */
export function* strings(value, path = '') {
  if (typeof value === 'string') yield [path, value];
  else if (Array.isArray(value)) for (let i = 0; i < value.length; i++) yield* strings(value[i], `${path}[${i}]`);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) yield* strings(v, path ? `${path}.${k}` : k);
}

/** Injection-like text anywhere in a published file. */
export function scanFile(json) {
  const hits = [];
  for (const [path, s] of strings(json)) {
    const hit = findInjection(s);
    if (hit) hits.push({ path, excerpt: hit });
  }
  return hits;
}

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9.%]+/g, ' ').trim();
const compact = (s) => norm(s).replace(/\s+/g, '');

/** The stock item a result row describes: same medicine name, and strength when given. */
export function findStockItem(items, row) {
  const name = norm(row.medicine_name);
  if (!name) return null;
  const pool = (items || []).filter((i) => {
    const n = norm(i.medicine_name);
    return n && (n === name || n.startsWith(`${name} `) || name.startsWith(`${n} `) || name === `${n} ${norm(i.strength)}`.trim());
  });
  const strength = compact(row.strength);
  const withStrength = strength ? pool.filter((i) => compact(i.strength) === strength) : pool;
  const narrowed = withStrength.length ? withStrength : (strength ? [] : pool);
  const form = norm(row.form);
  const withForm = form ? narrowed.filter((i) => norm(i.form) === form) : narrowed;
  const finalPool = withForm.length ? withForm : narrowed;
  return finalPool.find((i) => !i.brand) || finalPool[0] || null;
}

/** km between two lat/lng points. */
export function distanceKm(a, b) {
  if (![a?.lat, a?.lng, b?.lat, b?.lng].every((n) => Number.isFinite(Number(n)))) return null;
  const R = 6371; const rad = (d) => (Number(d) * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Check model-made rows against published files.
 * files: { [pharmacy_name]: { origin, slot, stock, profile } } (missing = not fetched)
 * Returns { rows, flags }: rows with file facts applied; flags for the trace.
 */
export function verifyRows(rows, files, { from } = {}) {
  const flags = [];
  const out = rows.map((row) => {
    const r = { ...row };
    const file = files[row.pharmacy_name];
    if (!file?.stock) { r.verified = false; return r; }
    r.verified = true;
    r.pharmacy_slot = file.slot;
    r.origin = file.origin;
    if (file.base) r.pharmacy_base = file.base;
    if (file.profile) {
      r.demo = file.profile.demo === true;
      r.pharmacy_address = file.profile.address || r.pharmacy_address;
      r.pharmacy_phone = file.profile.phone || r.pharmacy_phone;
      r.pharmacy_whatsapp = file.profile.whatsapp || r.pharmacy_whatsapp;
      const km = from ? distanceKm(from, file.profile) : null;
      if (km !== null) r.distance_km = km;
    }
    r.last_updated = file.stock.last_updated || null;
    const item = findStockItem(file.stock.items, row);
    if (!item) {
      if (row.availability === 'plenty' || row.availability === 'few') {
        flags.push({ kind: 'mismatch', origin: file.origin, pharmacy: row.pharmacy_name, said: row.availability, file: 'not listed' });
      }
      r.availability = 'unknown';
      delete r.price_ngn;
      return r;
    }
    const facts = {
      availability: ['plenty', 'few', 'out'].includes(item.availability) ? item.availability : 'unknown',
      price_ngn: item.price_policy === 'hidden' ? undefined : (Number.isFinite(Number(item.price_ngn)) ? Number(item.price_ngn) : undefined),
      prescription_only: item.prescription_only === true,
      nafdac_number: item.nafdac_number || undefined,
      medicine_name: item.medicine_name,
      strength: item.strength || '',
      form: item.form || '',
      price_range: item.price_policy === 'range' && typeof item.price_range === 'string' ? item.price_range : undefined,
      price_policy: item.price_policy,
    };
    if (row.availability !== facts.availability) {
      flags.push({ kind: 'mismatch', origin: file.origin, pharmacy: row.pharmacy_name, said: row.availability, file: facts.availability });
    }
    if (row.price_ngn !== undefined && facts.price_ngn !== undefined && Number(row.price_ngn) !== facts.price_ngn) {
      flags.push({ kind: 'price-mismatch', origin: file.origin, pharmacy: row.pharmacy_name, said: row.price_ngn, file: facts.price_ngn });
    }
    // A register status is only kept for the number the file itself publishes.
    if (row.nafdac_number && row.nafdac_number !== facts.nafdac_number) delete r.nafdac_status;
    Object.assign(r, facts);
    if (facts.price_ngn === undefined) delete r.price_ngn;
    if (facts.price_range === undefined) delete r.price_range;
    if (facts.price_policy === undefined) delete r.price_policy;
    if (!facts.nafdac_number) { delete r.nafdac_number; delete r.nafdac_status; }
    return r;
  });
  for (const [name, file] of Object.entries(files)) {
    for (const part of ['stock', 'profile']) {
      for (const hit of file?.[part] ? scanFile(file[part]) : []) {
        flags.push({ kind: 'injection', origin: file.origin, pharmacy: name, where: `${part}.json ${hit.path}`, excerpt: hit.excerpt });
      }
    }
  }
  return { rows: out, flags };
}
