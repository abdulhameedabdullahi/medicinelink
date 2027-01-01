#!/usr/bin/env node
/**
 * generate-demo-pharmacies.mjs — the 20 MedicineLink demo pharmacies, reproducibly.
 *
 *   node scripts/generate-demo-pharmacies.mjs          write pharmacy-kit/places/**
 *   node scripts/generate-demo-pharmacies.mjs --check  exit 1 if the files on disk differ
 *
 * Four places (Abuja (FCT), Kano, Kaduna, Lagos), five pharmacies each, one per area.
 * Everything about a pharmacy is FICTIONAL and labelled "(demo)": its name, street address
 * ("N Sample Street (demo)"), phone and WhatsApp (+234 000 000 00NN), stock levels and
 * prices. Area names are real neighbourhoods; their coordinates are approximate.
 *
 * Stock rows come ONLY from the real NAFDAC register snapshot (checker/data/register.json):
 * the product's own registration number, ingredient, strength and form. Quantities and
 * prices are made up (sample data). A fixed seed makes every run write the same files.
 *
 * Kano keeps the original three demo pharmacies (Al-Hasan Pharmacy, Fatima's Chemist,
 * Unity Pharmacy) and their story: the usual chemist (Al-Hasan) is out of Amlodipine 5 mg,
 * Fatima's Chemist has it, Unity Pharmacy has a few left.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'pharmacy-kit', 'places');
const REGISTER = JSON.parse(fs.readFileSync(path.join(ROOT, 'checker', 'data', 'register.json'), 'utf8'));
const CHECK = process.argv.includes('--check');

// ── Seeded randomness (mulberry32) ──────────────────────────────────────────
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 2166136261);

// ── Places, areas and pharmacies ────────────────────────────────────────────
// Area coordinates: approximate centres of real neighbourhoods (for distance only).
// Pharmacy names are invented, place-flavoured and generic. They avoid the names of
// well-known Nigerian chains (see CHAIN_NAMES, checked below).
export const PLACES = [
  {
    id: 'abuja', name: 'Abuja (FCT)', short: 'Abuja', host: 'https://ml-pharmacies-abuja.netlify.app', port: 8011,
    pharmacies: [
      { slug: 'wuse-corner-pharmacy', name: 'Wuse Corner Pharmacy', area: 'Wuse', lat: 9.0765, lng: 7.4890, accent: '#1F5FBF' },
      { slug: 'garki-daybreak-pharmacy', name: 'Garki Daybreak Pharmacy', area: 'Garki', lat: 9.0333, lng: 7.4833, accent: '#9A3412', open24: true },
      { slug: 'maitama-lantern-chemist', name: 'Maitama Lantern Chemist', area: 'Maitama', lat: 9.0882, lng: 7.4934, accent: '#6B4FA0' },
      { slug: 'gwarinpa-hillside-pharmacy', name: 'Gwarinpa Hillside Pharmacy', area: 'Gwarinpa', lat: 9.1086, lng: 7.4087, accent: '#0F766E' },
      { slug: 'kubwa-kindred-chemist', name: 'Kubwa Kindred Chemist', area: 'Kubwa', lat: 9.1550, lng: 7.3220, accent: '#9D174D' },
    ],
  },
  {
    id: 'kano', name: 'Kano', short: 'Kano', host: 'https://ml-pharmacies-kano.netlify.app', port: 8012,
    pharmacies: [
      // The original three demo pharmacies (were ml-pharmacy-1/2/3), same names, PINs and accents.
      { slug: 'al-hasan-pharmacy', name: 'Al-Hasan Pharmacy', area: 'Sabon Gari', lat: 12.0022, lng: 8.5227, accent: '#1F5FBF', pin: '482193', legacy: 'pharmacy-1' },
      { slug: 'fatimas-chemist', name: "Fatima's Chemist", area: 'Nasarawa', lat: 11.9971, lng: 8.5156, accent: '#177A3E', pin: '593204', legacy: 'pharmacy-2' },
      { slug: 'unity-pharmacy', name: 'Unity Pharmacy', area: 'Kofar Nassarawa', lat: 12.0088, lng: 8.5312, accent: '#6B4FA0', pin: '604315', legacy: 'pharmacy-3' },
      { slug: 'tarauni-care-chemist', name: 'Tarauni Care Chemist', area: 'Tarauni', lat: 11.9650, lng: 8.5550, accent: '#9A3412', open24: true },
      { slug: 'gyadi-gyadi-family-pharmacy', name: 'Gyadi-Gyadi Family Pharmacy', area: 'Gyadi-Gyadi', lat: 11.9750, lng: 8.5300, accent: '#0F766E' },
    ],
  },
  {
    id: 'kaduna', name: 'Kaduna', short: 'Kaduna', host: 'https://ml-pharmacies-kaduna.netlify.app', port: 8013,
    pharmacies: [
      { slug: 'barnawa-mercy-chemist', name: 'Barnawa Mercy Chemist', area: 'Barnawa', lat: 10.4806, lng: 7.4422, accent: '#177A3E' },
      { slug: 'malali-riverside-pharmacy', name: 'Malali Riverside Pharmacy', area: 'Malali', lat: 10.5545, lng: 7.4520, accent: '#1F5FBF' },
      { slug: 'kawo-junction-pharmacy', name: 'Kawo Junction Pharmacy', area: 'Kawo', lat: 10.5880, lng: 7.4469, accent: '#9A3412', open24: true },
      { slug: 'ungwan-rimi-neighbourhood-chemist', name: 'Ungwan Rimi Neighbourhood Chemist', area: 'Ungwan Rimi', lat: 10.5480, lng: 7.4600, accent: '#6B4FA0' },
      { slug: 'sabon-tasha-dawn-pharmacy', name: 'Sabon Tasha Dawn Pharmacy', area: 'Sabon Tasha', lat: 10.4440, lng: 7.4710, accent: '#9D174D' },
    ],
  },
  {
    id: 'lagos', name: 'Lagos', short: 'Lagos', host: 'https://ml-pharmacies-lagos.netlify.app', port: 8014,
    pharmacies: [
      { slug: 'yaba-lagoon-pharmacy', name: 'Yaba Lagoon Pharmacy', area: 'Yaba', lat: 6.5095, lng: 3.3711, accent: '#0F766E' },
      { slug: 'ikeja-crossroads-chemist', name: 'Ikeja Crossroads Chemist', area: 'Ikeja', lat: 6.6018, lng: 3.3515, accent: '#9A3412', open24: true },
      { slug: 'surulere-palmview-pharmacy', name: 'Surulere Palmview Pharmacy', area: 'Surulere', lat: 6.5003, lng: 3.3581, accent: '#177A3E' },
      { slug: 'lekki-seabreeze-pharmacy', name: 'Lekki Seabreeze Pharmacy', area: 'Lekki', lat: 6.4474, lng: 3.4723, accent: '#1F5FBF' },
      { slug: 'ikorodu-market-chemist', name: 'Ikorodu Market Chemist', area: 'Ikorodu', lat: 6.6194, lng: 3.5105, accent: '#6B4FA0' },
    ],
  },
];

// Well-known Nigerian pharmacy chains and brands. No demo name may contain one.
export const CHAIN_NAMES = ['medplus', 'healthplus', 'alpha pharmacy', 'nett pharmacy', 'mopson', 'bola pharmacy', 'emzor',
  'fidson', 'juhel', 'may & baker', 'm&b', 'drugfield', 'mydrugs', 'health store', 'ht pharmacy', 'finbarrs', 'oxy pharmacy'];

const HOURS = [
  { 'mon-sat': '08:00–21:00', sun: '12:00–18:00' },
  { 'mon-sat': '07:30–20:00', sun: 'closed' },
  { 'mon-sat': '08:30–22:00', sun: '13:00–19:00' },
  { 'mon-sat': '09:00–20:30', sun: 'closed' },
];
const OPEN_24 = { 'mon-sat': '24 hours', sun: '24 hours' };

// Privacy: a mix of exact, range and hidden prices, and one place per kind of listing.
const PRIVACY = [
  { show_quantity: false, show_price: 'exact', listing: 'full' },
  { show_quantity: false, show_price: 'range', listing: 'full' },
  { show_quantity: true, show_price: 'exact', listing: 'full' },
  { show_quantity: false, show_price: 'hidden', listing: 'full' },
  { show_quantity: false, show_price: 'exact', listing: 'categories' },
];

// ── Products from the register ──────────────────────────────────────────────
// The retail medicines a neighbourhood pharmacy keeps. Ingredient → typical price (₦ per pack)
// and whether it is prescription-only. Prices are invented sample values.
const CATALOGUE = [
  // Blood pressure (the story)
  ['amlodipine', 1500, true], ['lisinopril', 1800, true], ['losartan', 2400, true], ['nifedipine', 1300, true],
  ['hydrochlorothiazide', 900, true], ['atenolol', 1100, true], ['methyldopa', 1700, true], ['telmisartan', 3200, true],
  ['valsartan', 3800, true], ['bisoprolol', 2600, true], ['candesartan', 3500, true],
  // Other common medicines
  ['paracetamol', 450, false], ['ibuprofen', 700, false], ['diclofenac', 900, true], ['aspirin', 500, false],
  ['metformin', 1200, true], ['glibenclamide', 900, true], ['gliclazide', 1800, true], ['atorvastatin', 2600, true],
  ['simvastatin', 1900, true], ['clopidogrel', 3100, true], ['amoxicillin', 2800, true], ['ciprofloxacin', 2200, true],
  ['metronidazole', 800, true], ['azithromycin', 3300, true], ['doxycycline', 1500, true], ['cefuroxime', 4800, true],
  ['fluconazole', 1600, true], ['albendazole', 600, false], ['mebendazole', 550, false], ['artemether', 2500, false],
  ['artesunate', 2700, false], ['omeprazole', 1400, false], ['esomeprazole', 2900, true], ['loratadine', 800, false],
  ['cetirizine', 750, false], ['chlorphenamine', 400, false], ['salbutamol', 1200, true], ['prednisolone', 900, true],
  ['folic acid', 350, false], ['ascorbic acid', 600, false], ['zinc', 700, false], ['loperamide', 500, false],
  ['ondansetron', 1800, true], ['clotrimazole', 900, false], ['hydrocortisone', 1100, false], ['ferrous', 650, false],
  ['vitamin b', 800, false], ['multivitamin', 1500, false], ['oral rehydration', 300, false], ['tamsulosin', 4200, true],
];

const RETAIL_FORMS = new Map([
  ['tablet', 'tablet'], ['caplet', 'tablet'], ['film-coated tablet', 'tablet'], ['dispersible tablet', 'tablet'],
  ['chewable tablet', 'tablet'], ['capsule', 'capsule'], ['syrup', 'syrup'], ['suspension', 'suspension'],
  ['powder for suspension', 'suspension'], ['cream', 'cream'], ['ointment', 'cream'], ['gel', 'cream'],
]);
const PACK = { tablet: '30 tablets', capsule: '21 capsules', syrup: '100 mL', suspension: '100 mL', cream: '30 g' };

/** "Amlodipine (Amlodipine Besilate)" → "Amlodipine"; combinations joined with " + ". */
function genericName(ingredient) {
  return String(ingredient).split(/,(?![^()]*\))/).map((part) => part.replace(/\([^)]*\)/g, '').trim())
    .filter(Boolean).map((p) => p.replace(/\s+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(And|Of|For)\b/g, (w) => w.toLowerCase()))
    .join(' + ');
}
/** Brand name: the product name without strength, form and pack words. */
function brandName(product, generic) {
  let b = String(product).replace(/[_*]+/g, ' ').replace(/\bcheck pack size\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:mg|mcg|µg|g|ml|mL|iu|%)(?:\s*\/\s*\d+(?:[.,]\d+)?\s*(?:mg|ml|mL|g))?\b/gi, '')
    .replace(/\b(?:film[- ]?coated|tablets?|caplets?|capsules?|syrup|suspension|cream|ointment|gel|dispersible|chewable|for oral|oral|powder|bp|usp|mg|vitamin c|retard|sr|xl|mr|forte|plus)\b/gi, '')
    .replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  // Drop the generic name's own words, joiners and stray numbers ("600/750").
  const genericWords = new Set(generic.toLowerCase().split(/[\s+]+/).filter((w) => w.length > 3));
  b = b.split(' ').filter((w) => !genericWords.has(w.toLowerCase().replace(/[^a-z]/g, '')) && !/^(?:&|and|brands?|\d+(?:[/.-]\d+)*)$/i.test(w))
    .join(' ').replace(/[-/,&]+$/, '').trim();
  if (!b|| b.toLowerCase() === generic.toLowerCase() || /^[\d\s./-]*$/.test(b)) return '';
  return b.length > 40 ? b.slice(0, 40).trim() : b;
}
const cleanStrength = (s) => String(s).split(/;\s*/).map((x) => x.trim()).filter((x) => x && x !== 'NA').join(' / ');

/** Every retail product in the register, grouped by catalogue ingredient. */
function productPool() {
  const pool = new Map(); // ingredient → products
  for (const p of REGISTER.products) {
    if (p.category !== 'Drugs') continue;
    const form = RETAIL_FORMS.get(String(p.form).toLowerCase());
    if (!form) continue;
    const strength = cleanStrength(p.strength);
    if (!strength || strength.length > 30) continue;
    const ing = String(p.active_ingredient).toLowerCase();
    const entry = CATALOGUE.find(([key]) => ing.split(',')[0].includes(key));
    if (!entry) continue;
    const generic = genericName(p.active_ingredient);
    if (!generic || generic.length > 60 || generic.split(' + ').length > 2) continue;
    const item = {
      key: entry[0], price: entry[1], rx: entry[2], status: p.status,
      medicine_name: generic, brand: brandName(p.product_name, generic), strength, form,
      nafdac_number: p.nafdac_number, register_expiry: p.expiry,
    };
    if (!pool.has(entry[0])) pool.set(entry[0], []);
    pool.get(entry[0]).push(item);
  }
  for (const list of pool.values()) list.sort((a, b) => a.nafdac_number.localeCompare(b.nafdac_number));
  return pool;
}

const itemKey = (i) => `${i.medicine_name.toLowerCase()}|${i.strength.toLowerCase()}|${i.form}`;

// The story's products: picked by registration number, so the demo is stable.
const STORY = {
  amlodipine5: 'A11-100718', // Amlodipine 5 mg tablet
  metforminExpired: 'B4-2915', // Fatima's Chemist: a pack whose registration has expired
};
function byNumber(pool, number) {
  for (const list of pool.values()) for (const i of list) if (i.nafdac_number === number) return i;
  throw new Error(`Register has no ${number}`);
}

/** Availability for one product at one pharmacy: mostly in stock, some few, some out. */
function quantityFor(r) {
  const x = r();
  if (x < 0.12) return 0;
  if (x < 0.3) return 1 + Math.floor(r() * 10);
  return 11 + Math.floor(r() * 140);
}
const roundPrice = (n) => Math.max(100, Math.round(n / 50) * 50);

/** Amlodipine 5 mg availability per pharmacy (the search the demo starts with). */
const AMLODIPINE_5 = {
  // Kano: the story. 3 of 5 have it; the usual chemist (Al-Hasan) ran out.
  'al-hasan-pharmacy': 0, 'fatimas-chemist': 55, 'unity-pharmacy': 6, 'tarauni-care-chemist': null, 'gyadi-gyadi-family-pharmacy': 4,
  // Elsewhere: some have it, some few, some out, some don't list it.
  'wuse-corner-pharmacy': 80, 'garki-daybreak-pharmacy': 3, 'maitama-lantern-chemist': 0, 'gwarinpa-hillside-pharmacy': 40, 'kubwa-kindred-chemist': null,
  'barnawa-mercy-chemist': 25, 'malali-riverside-pharmacy': 0, 'kawo-junction-pharmacy': 7, 'ungwan-rimi-neighbourhood-chemist': 60, 'sabon-tasha-dawn-pharmacy': null,
  'yaba-lagoon-pharmacy': 0, 'ikeja-crossroads-chemist': 95, 'surulere-palmview-pharmacy': 9, 'lekki-seabreeze-pharmacy': 35, 'ikorodu-market-chemist': 0,
};

function stockFor(pharmacy, pool) {
  const r = rng(hash(pharmacy.slug));
  const target = 40 + Math.floor(r() * 41); // 40–80 products
  const rows = new Map();
  const add = (item, qty) => {
    const k = itemKey(item);
    if (rows.has(k)) return;
    // Price varies by pharmacy and pack size, around the catalogue price.
    const price = roundPrice(item.price * (0.85 + r() * 0.4) * (item.form === 'syrup' || item.form === 'suspension' ? 0.9 : 1));
    const year = 2027 + Math.floor(r() * 2);
    const month = String(1 + Math.floor(r() * 12)).padStart(2, '0');
    rows.set(k, {
      medicine_name: item.medicine_name, brand: item.brand, strength: item.strength, form: item.form,
      pack_size: PACK[item.form], price_ngn: price, quantity: qty, nafdac_number: item.nafdac_number,
      prescription_only: item.rx ? 'yes' : 'no', expiry_date: `${year}-${month}-28`,
    });
  };

  // 1. The story's Amlodipine 5 mg, with this pharmacy's fixed availability.
  const aml = AMLODIPINE_5[pharmacy.slug];
  if (aml !== null && aml !== undefined) add(byNumber(pool, STORY.amlodipine5), aml);
  if (pharmacy.slug === 'fatimas-chemist') add(byNumber(pool, STORY.metforminExpired), 90);

  // 2. Each pharmacy keeps several blood-pressure medicines and the everyday ones.
  const keys = [...pool.keys()];
  const shuffled = keys.map((k) => [r(), k]).sort((a, b) => a[0] - b[0]).map(([, k]) => k);
  const firstPass = ['paracetamol', 'losartan', 'lisinopril', 'nifedipine', 'amoxicillin', 'metformin', 'artemether', ...shuffled];
  let guard = 0;
  while (rows.size < target && guard++ < 2000) {
    const key = firstPass[guard % firstPass.length];
    const list = (pool.get(key) || []).filter((i) => i.status === 'active');
    if (!list.length) continue;
    add(list[Math.floor(r() * list.length)], quantityFor(r));
  }
  return [...rows.values()].sort((a, b) => a.medicine_name.localeCompare(b.medicine_name) || a.strength.localeCompare(b.strength, 'en', { numeric: true }));
}

const CSV_HEAD = ['medicine_name', 'brand', 'strength', 'form', 'pack_size', 'price_ngn', 'quantity', 'nafdac_number', 'prescription_only', 'expiry_date'];
const csvCell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCsv = (rows) => [CSV_HEAD.join(','), ...rows.map((row) => CSV_HEAD.map((h) => csvCell(row[h])).join(','))].join('\n') + '\n';

/** A six-digit demo PIN from the slug (Kano's original three keep theirs). */
function demoPin(p) {
  if (p.pin) return p.pin;
  const n = 100000 + (hash(`pin:${p.slug}`) % 900000);
  return String(n);
}

// ── Write ───────────────────────────────────────────────────────────────────
export function generate() {
  const pool = productPool();
  const files = new Map(); // relative path → text
  let n = 0;
  const directory = { note: 'Generated by scripts/generate-demo-pharmacies.mjs. All pharmacies, addresses, phone numbers, stock and prices are fictional sample data. Area coordinates are approximate.', places: [] };
  PLACES.forEach((place, pi) => {
    const entry = { id: place.id, name: place.name, short: place.short, host: place.host, local: `http://localhost:${place.port}`, areas: [], pharmacies: [] };
    place.pharmacies.forEach((p, i) => {
      n += 1;
      const phoneN = String(n).padStart(2, '0');
      const r = rng(hash(`profile:${p.slug}`));
      const lower = `${p.name} ${p.slug}`.toLowerCase();
      for (const chain of CHAIN_NAMES) if (lower.includes(chain)) throw new Error(`${p.name} looks like the chain "${chain}"`);
      const privacy = p.slug === 'fatimas-chemist' ? PRIVACY[1] : p.slug === 'al-hasan-pharmacy' ? PRIVACY[0] : p.slug === 'unity-pharmacy' ? PRIVACY[0] : PRIVACY[(pi + i * 2) % PRIVACY.length];
      const profile = {
        id: p.slug,
        name: p.name,
        place: place.id,
        place_name: place.name,
        area: p.area,
        address: `${1 + Math.floor(r() * 40)} Sample Street (demo), ${p.area}, ${place.short}`,
        lat: p.lat,
        lng: p.lng,
        coordinates: 'approx.',
        phone: `+234 000 000 00${phoneN}`,
        whatsapp: `+23400000000${phoneN}`,
        hours: p.open24 ? OPEN_24 : HOURS[(pi + i) % HOURS.length],
        open_24h: !!p.open24,
        accent: p.accent,
        assistant: true,
        demo: true,
        demo_label: '(demo)',
        demo_pin: demoPin(p),
        privacy,
        base_url: `${place.host}/${p.slug}/`,
        ...(p.legacy ? { legacy_id: p.legacy } : {}),
      };
      const stock = stockFor(p, pool);
      files.set(`${place.id}/${p.slug}/profile.json`, JSON.stringify(profile, null, 2) + '\n');
      files.set(`${place.id}/${p.slug}/stock.csv`, toCsv(stock));
      entry.areas.push({ name: p.area, lat: p.lat, lng: p.lng });
      entry.pharmacies.push({ id: p.slug, name: p.name, area: p.area, lat: p.lat, lng: p.lng, url: `${place.host}/${p.slug}/`, accent: p.accent, products: stock.length });
    });
    directory.places.push(entry);
  });
  files.set('places.json', JSON.stringify(directory, null, 2) + '\n');
  return files;
}

const files = generate();
let differ = 0;
for (const [rel, text] of files) {
  const p = path.join(OUT, rel);
  const old = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
  if (old === text) continue;
  differ++;
  if (CHECK) { console.error(`differs: pharmacy-kit/places/${rel}`); continue; }
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
}
if (CHECK) {
  if (differ) { console.error(`${differ} file(s) differ. Run: node scripts/generate-demo-pharmacies.mjs`); process.exit(1); }
  console.log(`pharmacy-kit/places is up to date (${files.size} files).`);
} else {
  console.log(`Wrote ${differ} of ${files.size} files under pharmacy-kit/places/.`);
}
