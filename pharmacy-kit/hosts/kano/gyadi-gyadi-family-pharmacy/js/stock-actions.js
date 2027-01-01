// The pharmacy's read actions, shared by its own page (site-actions.js) and the bridge
// MedicineLink calls (bridge/bridge-actions.js), so both answer exactly the same.
//
//   get_stock       the matching items (fuzzy: "amlodipin" finds Amlodipine), with only
//                   the fields a search shows, plus the pharmacy's name and contact details
//   stock_summary   how many medicines are listed, how many in stock / few left / out,
//                   categories and the update time, within the privacy settings
//   get_store_info  address, hours, phone, WhatsApp
//
// Every value comes from this pharmacy's stock and profile; nothing is invented. The
// stock is the one the pharmacist last published (Update stock, kept by the MedicineLink
// worker), or this site's built-in stock.json when nothing was published.

const ITEM_FIELDS = ['medicine_name', 'brand', 'strength', 'form', 'availability', 'price_ngn', 'price_range', 'price_policy', 'prescription_only', 'nafdac_number'];
const MAX_ITEMS = 5;

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.%/+ ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Edit distance, stopping early once it passes `max`. */
export function editDistance(a, b, max = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
const allowedTypos = (word) => (word.length <= 4 ? 0 : word.length <= 7 ? 1 : 2);

/** Split a question into the medicine words, the strength and the form it names. */
export function parseMedicineQuery(text) {
  let s = norm(text);
  const strength = s.match(/\b(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|%)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:mg|ml|g))?\b/);
  if (strength) s = s.replace(strength[0], ' ');
  const FORM_WORDS = { tablet: 'tablet', tablets: 'tablet', tab: 'tablet', tabs: 'tablet', caplet: 'tablet', capsule: 'capsule', capsules: 'capsule', caps: 'capsule', syrup: 'syrup', suspension: 'suspension', cream: 'cream', ointment: 'cream', injection: 'injection' };
  let form = '';
  const words = s.split(' ').filter((w) => {
    if (FORM_WORDS[w]) { form = FORM_WORDS[w]; return false; }
    return w.length > 1 && !STOP_WORDS.has(w);
  });
  return { words, strength: strength ? strength[0].replace(/\s+/g, ' ') : '', form };
}
const STOP_WORDS = new Set(['do', 'you', 'have', 'has', 'any', 'is', 'there', 'the', 'a', 'an', 'of', 'for', 'me', 'my', 'in', 'stock', 'please', 'pls', 'i', 'need', 'want', 'looking', 'find', 'get', 'can', 'some', 'sell', 'it', 'available', 'how', 'much', 'price', 'what', 'about', 'and', 'with', 'your', 'at', 'pack', 'packs', 'mg']);

/** The stock item names a word could be: exact word, prefix, or a near miss. */
function nameScore(item, words) {
  const name = norm(item.medicine_name).split(/[ +/]+/).filter(Boolean);
  const brand = norm(item.brand).split(' ').filter(Boolean);
  let exact = 0; let fuzzy = 0;
  for (const w of words) {
    if (name.includes(w) || brand.includes(w)) { exact++; continue; }
    if (w.length >= 4 && [...name, ...brand].some((n) => n.startsWith(w))) { exact++; continue; }
    if ([...name, ...brand].some((n) => n.length > 3 && editDistance(w, n, 2) <= allowedTypos(n))) fuzzy++;
  }
  return { exact, fuzzy };
}

/**
 * Items matching `medicine` (narrowed by strength and form when those match), and the
 * name the search was corrected to, if it was misspelled.
 */
export function searchStock(items, medicine, strength = '', form = '') {
  const parsed = parseMedicineQuery([medicine, strength, form].filter(Boolean).join(' '));
  const words = parsed.words;
  if (!words.length) return { items: [], corrected: null };
  const scored = items.map((item) => ({ item, ...nameScore(item, words) }));
  let pool = scored.filter((s) => s.exact > 0).map((s) => s.item);
  let corrected = null;
  if (!pool.length) {
    pool = scored.filter((s) => s.fuzzy > 0).map((s) => s.item);
    if (pool.length) corrected = pool[0].medicine_name.split(' + ')[0];
  }
  const sq = norm(parsed.strength || strength).replace(/\s/g, '');
  if (sq) {
    // "5 mg" matches "5 mg" and "5 mg / 40 mg", never "15 mg".
    const withS = pool.filter((i) => { const s = norm(i.strength).replace(/\s/g, ''); return s === sq || s.startsWith(`${sq}/`); });
    if (withS.length) pool = withS;
  }
  const fq = parsed.form || norm(form).replace(/s$/, '');
  if (fq) {
    const withF = pool.filter((i) => norm(i.form) === fq);
    if (withF.length) pool = withF;
  }
  return { items: pool, corrected };
}

/** Back-compatible: just the items. */
export function searchItems(items, medicine, strength, form) {
  return searchStock(items, medicine, strength, form).items;
}

/** A known medicine name (from the register) close to `word`, for "Showing results for". */
export function correctToKnown(word, known = []) {
  const w = norm(word);
  if (!w || w.length < 4) return null;
  let best = null; let bestD = 9;
  for (const name of known) {
    const n = norm(name);
    if (n === w) return name;
    const d = editDistance(w, n, 2);
    if (d <= allowedTypos(n) && d < bestD) { best = name; bestD = d; }
  }
  return best;
}

function publicItem(item, privacy) {
  const out = {};
  for (const k of ITEM_FIELDS) if (item[k] !== undefined && item[k] !== null && item[k] !== '') out[k] = item[k];
  if (item.price_policy === 'hidden') delete out.price_ngn;
  if (privacy?.show_quantity === true && Number.isFinite(Number(item.quantity))) out.quantity = Number(item.quantity);
  return out;
}

/** The compact get_stock answer. */
export function stockAnswer(stock, profile, { medicine, strength, form }, known = []) {
  const { items: found, corrected } = searchStock(stock.items || [], medicine, strength, form);
  const items = found.slice(0, MAX_ITEMS).map((item) => publicItem(item, stock.privacy));
  const answer = { pharmacy: profile?.name, found: items.length > 0, items, last_updated: stock.last_updated };
  if (corrected) answer.showing_results_for = corrected;
  const words = parseMedicineQuery(medicine).words;
  if (words.length) answer.asked_for = words.join(' ').replace(/\b\w/g, (c) => c.toUpperCase());
  // A shortened or misspelled name that still matched ("amlodipin"): say what was shown.
  if (!corrected && found.length && words.length) {
    const nameWords = norm(found[0].medicine_name).split(/[^a-z0-9]+/);
    const missing = words.find((w) => !nameWords.includes(norm(w)));
    if (missing) {
      const hit = found[0].medicine_name.split(/[\s+/]+/).find((n) => norm(n).startsWith(norm(missing)) || editDistance(norm(missing), norm(n), 2) <= 2);
      if (hit) answer.showing_results_for = hit;
    }
  }
  if (!items.length) {
    const guess = words.length ? correctToKnown(words.join(' '), known) || correctToKnown(words[0], known) : null;
    if (guess && norm(guess) !== norm(words.join(' '))) answer.showing_results_for = guess;
    answer.note = 'This pharmacy does not list it. Other pharmacies on MedicineLink may.';
  }
  if (found.length > MAX_ITEMS) answer.more = found.length - MAX_ITEMS;
  for (const k of ['address', 'phone', 'whatsapp']) if (profile?.[k]) answer[k] = profile[k];
  return answer;
}

// Plain-English categories for the summary, by the medicine's name.
const CATEGORIES = [
  ['Blood pressure and heart', /amlodipine|lisinopril|losartan|nifedipine|hydrochlorothiazide|atenolol|methyldopa|telmisartan|valsartan|bisoprolol|candesartan|clopidogrel|atorvastatin|simvastatin|aspirin/],
  ['Diabetes', /metformin|glibenclamide|gliclazide/],
  ['Pain and fever', /paracetamol|ibuprofen|diclofenac/],
  ['Antibiotics and infections', /amoxicillin|ciprofloxacin|metronidazole|azithromycin|doxycycline|cefuroxime|fluconazole|clotrimazole/],
  ['Malaria', /artemether|artesunate|lumefantrine/],
  ['Allergy and breathing', /loratadine|cetirizine|chlorphenamine|salbutamol|prednisolone/],
  ['Stomach', /omeprazole|esomeprazole|loperamide|ondansetron|albendazole|mebendazole|rehydration/],
  ['Vitamins and supplements', /folic|ascorbic|zinc|ferrous|vitamin|multivit/],
];
export function categoryOf(item) {
  const n = norm(item.medicine_name);
  for (const [label, re] of CATEGORIES) if (re.test(n)) return label;
  return 'Other medicines';
}

/** The stock_summary answer: counts, never exact quantities unless the pharmacy shows them. */
export function stockSummary(stock, profile) {
  const items = stock.items || [];
  const privacy = stock.privacy || {};
  const count = (a) => items.filter((i) => i.availability === a).length;
  const cats = new Map();
  for (const i of items) {
    const c = categoryOf(i);
    const e = cats.get(c) || { name: c, listed: 0, available: 0 };
    e.listed++;
    if (i.availability !== 'out') e.available++;
    cats.set(c, e);
  }
  const categories = [...cats.values()].sort((a, b) => b.listed - a.listed);
  const answer = {
    pharmacy: profile?.name,
    listed: items.length,
    categories: categories.map((c) => ({ name: c.name, listed: c.listed, available: c.available })),
    last_updated: stock.last_updated,
    listing: privacy.listing === 'categories' ? 'categories' : 'full',
  };
  if (privacy.listing !== 'categories') {
    answer.in_stock = count('plenty');
    answer.few_left = count('few');
    answer.out_of_stock = count('out');
  } else {
    answer.available = items.filter((i) => i.availability !== 'out').length;
  }
  if (privacy.show_quantity === true) {
    answer.units_in_stock = items.reduce((n, i) => n + (Number.isFinite(Number(i.quantity)) ? Number(i.quantity) : 0), 0);
  }
  return answer;
}

/** The latest stock: what the pharmacist published, else the site's stock.json. */
export async function loadStock(base, { fetchImpl = fetch } = {}) {
  const local = async () => {
    const r = await fetchImpl(new URL('stock.json', base), { cache: 'no-store', credentials: 'omit' });
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    return { ...(await r.json()), source: 'site' };
  };
  try {
    const cfg = await (await fetchImpl(new URL('config.json', base), { cache: 'no-store', credentials: 'omit' })).json();
    const profile = await (await fetchImpl(new URL('profile.json', base), { cache: 'no-store', credentials: 'omit' })).json();
    if (cfg?.holds_api && profile?.id) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
      try {
        const r = await fetchImpl(`${cfg.holds_api}/pharmacies/${encodeURIComponent(profile.id)}/stock`, { cache: 'no-store', credentials: 'omit', signal: ctrl?.signal });
        if (r.ok) {
          const data = await r.json();
          if (data?.ok && data.stock && Array.isArray(data.stock.items)) return { ...data.stock, source: 'published' };
        }
      } finally { if (timer) clearTimeout(timer); }
    }
  } catch { /* the worker is not reachable: use the built-in stock */ }
  return local();
}

/** The listing: profile.json with what the pharmacist published (hours, phone, accent). */
export async function loadProfile(base, { fetchImpl = fetch } = {}) {
  const r = await fetchImpl(new URL('profile.json', base), { cache: 'no-store', credentials: 'omit' });
  if (!r.ok) throw new Error(`profile.json returned ${r.status}`);
  const profile = await r.json();
  try {
    const cfg = await (await fetchImpl(new URL('config.json', base), { cache: 'no-store', credentials: 'omit' })).json();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
    try {
      const p = await fetchImpl(`${cfg.holds_api}/pharmacies/${encodeURIComponent(profile.id)}/listing`, { cache: 'no-store', credentials: 'omit', signal: ctrl?.signal });
      if (p.ok) {
        const data = await p.json();
        if (data?.ok && data.listing) return { ...profile, ...data.listing, listing_published: true };
      }
    } finally { if (timer) clearTimeout(timer); }
  } catch { /* use the built-in listing */ }
  return profile;
}

/** get_stock, stock_summary and get_store_info for `base` (the site's root URL). */
export function readActions(base, policy = {}) {
  let stockCache = null;
  let stockAt = 0;
  let profileCache = null;
  let knownCache = null;
  // A published stock list replaces the built-in one; re-read it at most once a minute.
  const stock = async () => {
    if (!stockCache || Date.now() - stockAt > 60_000) { stockCache = await loadStock(base); stockAt = Date.now(); }
    return stockCache;
  };
  const profile = async () => (profileCache ||= await loadProfile(base));
  const known = async () => {
    if (knownCache) return knownCache;
    try {
      const r = await fetch(new URL('data/medicine-names.json', base), { credentials: 'omit' });
      knownCache = r.ok ? (await r.json()).names || [] : [];
    } catch { knownCache = []; }
    return knownCache;
  };

  return [
    {
      name: 'get_stock',
      description: 'Stock and price of one medicine at this pharmacy (spelling mistakes are matched). Sample data.',
      effect: 'read',
      // Each read is a few small files, and at most two 2.5 s worker calls.
      timeoutMs: 8000,
      ...policy,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          medicine: { type: 'string', maxLength: 100, description: 'Medicine name, e.g. "Amlodipine"' },
          strength: { type: 'string', maxLength: 40, description: 'e.g. "5 mg"' },
          form: { type: 'string', maxLength: 40, description: 'e.g. "tablet"' },
        },
        required: ['medicine'],
      },
      execute: async (args) => stockAnswer(await stock(), await profile(), args, await known()),
    },
    {
      name: 'stock_summary',
      description: 'How many medicines this pharmacy lists, how many are in stock, few left or out, by category, and when the list was updated.',
      effect: 'read',
      // Each read is a few small files, and at most two 2.5 s worker calls.
      timeoutMs: 8000,
      ...policy,
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      execute: async () => stockSummary(await stock(), await profile()),
    },
    {
      name: 'get_store_info',
      description: "This pharmacy's address, opening hours, phone and WhatsApp.",
      effect: 'read',
      // Each read is a few small files, and at most two 2.5 s worker calls.
      timeoutMs: 8000,
      ...policy,
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      execute: async () => {
        const p = await profile();
        return { name: p.name, address: p.address, area: p.area, phone: p.phone, whatsapp: p.whatsapp, hours: p.hours, open_24h: p.open_24h === true, demo: p.demo };
      },
    },
  ];
}
