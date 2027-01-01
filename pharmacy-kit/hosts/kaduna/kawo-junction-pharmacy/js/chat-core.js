// The pharmacy chat's rules, with no DOM: what a question is about, the reply guard, and
// the fixed replies built from tool data. chat.js uses them on the page; the unit tests
// use them directly (tests/chat.test.mjs).
//
// The model writes a short sentence around what the tools found. The page never shows a
// tool's raw output: stock is shown as cards built from the tool's data. A model sentence
// is discarded, and replaced by a fixed sentence built from the same data, when it has
// JSON or code in it, is too long, or names a pharmacy, medicine or number that the tool
// data does not contain exactly ("Fatina's", "Paracetamil", a price nobody published).

import { editDistance, parseMedicineQuery } from './stock-actions.js';

const ADVICE_RE = /\b(instead|alternative|substitut|replace (?:it|my)|how (?:much|many) (?:should|can|do) i (?:take|give|use)|how often|dos(?:e|age|ing)|side[- ]effects?|is it safe|can i (?:take|give|mix|use)|should i (?:take|stop|use)|pregnan|breastfeed|interact|diagnos|what (?:is|could) (?:wrong|causing)|treat(?:ment)? for|what (?:medicine|drug|tablet)s? (?:for|is good|should))\b/i;
const SUMMARY_RE = /\b(how many (?:medicines?|drugs?|products?|items?|things?)|how many (?:are |do you have )?(?:left|in stock|available)|what(?:'s| is) (?:left|in stock|available)|(?:products?|medicines?|items?|stock) left|stock (?:summary|level|count)|everything you (?:have|stock|sell)|what do you (?:have|stock|sell)|list (?:of )?(?:your )?(?:medicines|stock|products))\b/i;
const STORE_RE = /\b(open(?:ing)?|close|closing|hours?|when (?:are|do) you|where (?:are|is) (?:you|the (?:shop|pharmacy))|address|located|location|directions?|phone|call you|contact|whats ?app|sunday|saturday|weekend|24 ?hours?)\b/i;
const HOLD_RE = /\b(hold|keep|reserve|put (?:it |one |some )?aside|set aside|save (?:it|one|two|some)|book)\b/i;
const GREETING_RE = /^\s*(hi|hello|hey|good (?:morning|afternoon|evening)|salam|sannu|assalamu ?alaikum|thanks?(?: you)?|ok(?:ay)?)\W*$/i;

/** What a visitor's message is about: advice | summary | store | hold | greeting | stock. */
export function classify(text) {
  const s = String(text || '');
  if (ADVICE_RE.test(s)) return 'advice';
  if (HOLD_RE.test(s)) return 'hold';
  if (SUMMARY_RE.test(s)) return 'summary';
  if (STORE_RE.test(s) && !parseMedicineQuery(s).strength) return 'store';
  if (GREETING_RE.test(s)) return 'greeting';
  return 'stock';
}

const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1 };

/**
 * "Hold 2 for me till 5pm" → { quantity: 2, pick_up_by: ISO, medicine }. The time is read
 * in the pharmacy's own clock (Africa/Lagos, UTC+1).
 */
export function parseHold(text, now = new Date()) {
  const s = String(text || '').toLowerCase();
  let quantity = 1;
  const q = s.match(/\b(?:hold|keep|reserve|save|book|put aside)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|a|an)\b/) || s.match(/\b(\d{1,2})\s*(?:packs?|boxes|cards?|bottles?|strips?)\b/);
  if (q) quantity = Number(q[1]) || WORD_NUMBERS[q[1]] || 1;
  quantity = Math.min(20, Math.max(1, quantity));
  let pick_up_by = null;
  const day = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Lagos' });
  const t = s.match(/\b(?:till|until|by|before|at|for)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  const inH = s.match(/\bin\s+(\d{1,2}|an?|one|two|three)\s+hours?\b/);
  if (t) {
    let h = Number(t[1]); const m = Number(t[2] || 0);
    if (t[3] === 'pm' && h < 12) h += 12;
    if (t[3] === 'am' && h === 12) h = 0;
    if (!t[3] && h >= 1 && h <= 7) h += 12; // "till 5" means 5 pm
    if (h <= 23 && m <= 59) {
      let when = new Date(`${day}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+01:00`);
      if (when.getTime() <= now.getTime()) when = new Date(when.getTime() + 86400_000);
      pick_up_by = when.toISOString();
    }
  } else if (inH) {
    const n = Number(inH[1]) || WORD_NUMBERS[inH[1]] || 1;
    pick_up_by = new Date(now.getTime() + n * 3600_000).toISOString();
  }
  const stripped = s.replace(/\b(?:please|pls|can you|could you|hold|keep|reserve|save|book|put aside|for me|me|till|until|by|before|at|in|hours?|packs?|of|the|it|them|today|tomorrow)\b/g, ' ')
    .replace(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b/g, ' ');
  const medicine = parseMedicineQuery(stripped).words.filter((w) => !/^\d+$/.test(w) && !WORD_NUMBERS[w]).join(' ');
  return { quantity, pick_up_by, medicine };
}

// ── Labels ──────────────────────────────────────────────────────────────────
export const AVAILABILITY = { plenty: 'Has it', few: 'Few left', out: 'Not today' };
export const itemLabel = (i) => [i.medicine_name, i.strength, i.form].filter(Boolean).join(' ');
export function priceText(i) {
  if (i.price_policy === 'hidden') return 'Price on request';
  if (i.price_range) return i.price_range;
  const n = Number(i.price_ngn);
  return Number.isFinite(n) && n > 0 ? `₦${n.toLocaleString('en-NG')}` : 'Price on request';
}
export function ageText(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const mins = Math.floor((now - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}
const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);

// ── Fixed replies, built only from tool data ────────────────────────────────

/** The reply to a stock question, from a get_stock result. */
export function stockSentence(r, query = '') {
  const parts = [];
  if (r.showing_results_for) parts.push(`Showing results for ${r.showing_results_for}.`);
  if (!r.found || !r.items?.length) {
    parts.push(`We don't list ${r.showing_results_for || r.asked_for || query || 'that'}. Try searching other pharmacies on MedicineLink.`);
    return parts.join(' ');
  }
  const items = r.items;
  const names = [...new Set(items.map((i) => i.medicine_name))];
  const strengths = [...new Set(items.map((i) => i.strength).filter(Boolean))];
  const asked = parseMedicineQuery(query).strength;
  if (names.length === 1 && strengths.length > 1 && !asked) {
    parts.push(`Yes, ${r.pharmacy} has ${names[0]} in ${strengths.length} strengths: ${list(strengths)}. Which strength do you need?`);
    return parts.join(' ');
  }
  const first = items[0];
  const label = itemLabel(first);
  if (first.availability === 'out') parts.push(`${r.pharmacy} has no ${label} today.`);
  else if (first.availability === 'few') parts.push(`Yes, ${r.pharmacy} has ${label}, but only a few are left.`);
  else parts.push(`Yes, ${r.pharmacy} has ${label}.`);
  if (items.length > 1) parts.push(`${items.length} matches are shown below.`);
  return parts.join(' ');
}

/**
 * "Showing results for Paracetamol" when the visitor's own words were misspelled, even if
 * the model corrected the spelling before calling the tool (so the tool saw no mistake).
 * Returns the matched name word, or null when every word the visitor typed is in a match.
 */
export function showingResultsFor(query, items = []) {
  if (!items?.length) return null;
  const norm = (w) => String(w || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const nameWords = [...new Set(items.flatMap((i) => [i.medicine_name, i.brand].filter(Boolean).join(' ').split(/[\s+/(),-]+/)).filter(Boolean))];
  const known = new Set(nameWords.map(norm));
  for (const w of parseMedicineQuery(query).words) {
    const n = norm(w);
    if (n.length < 4 || known.has(n)) continue;
    const hit = nameWords.find((k) => norm(k).startsWith(n) || editDistance(n, norm(k), 2) <= 2);
    if (hit) return hit;
  }
  return null;
}

/** "We list 64 medicines; 51 in stock, 6 running low and 7 out today." */
export function summarySentence(s, now = Date.now()) {
  const age = ageText(s.last_updated, now);
  const when = age ? ` Updated ${age}.` : '';
  if (s.listing === 'categories') {
    return `We list ${s.listed} medicines in ${s.categories.length} groups; ${s.available} are available today.${when}`;
  }
  return `We list ${s.listed} medicines; ${s.in_stock} in stock, ${s.few_left} running low and ${s.out_of_stock} out today.${when}`;
}

export function storeSentence(i) {
  const hours = i.open_24h ? 'Open 24 hours, every day.' : `Open Monday to Saturday ${i.hours?.['mon-sat'] || 'hours not given'}; Sunday ${i.hours?.sun || 'hours not given'}.`;
  return `${i.name} is at ${i.address}. ${hours} Call ${i.phone}.`;
}

export const ADVICE_REPLY = 'I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor.';
export const GREETING_REPLY = (name) => `Hello. Ask me whether ${name} has a medicine, how many medicines we list, or when we open. I can also ask the pharmacist to hold one for you.`;
export const OFFTOPIC_REPLY = (name) => `I can only help with the medicines, stock, opening hours and holds of ${name}. For anything else, please call the pharmacy.`;

// ── The reply guard ─────────────────────────────────────────────────────────

/** Every word and number the tool data allows a reply to use. */
function vocabulary(data) {
  const words = new Set(); const numbers = new Set();
  const walk = (v) => {
    if (v === null || v === undefined) return;
    if (typeof v === 'number') { numbers.add(String(v)); numbers.add(v.toLocaleString('en-NG')); return; }
    if (typeof v === 'string') {
      for (const w of v.toLowerCase().split(/[^a-z0-9'’.%-]+/)) if (w) words.add(w.replace(/[.'’]+$/, ''));
      for (const n of v.match(/\d[\d,.]*/g) || []) numbers.add(n.replace(/[.,]$/, ''));
      return;
    }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(data);
  return { words, numbers };
}

/**
 * Whether the model's sentence may be shown. Returns { ok, reason }.
 * data: the tool results of this turn (get_stock, stock_summary, get_store_info…).
 */
export function guardReply(text, data, { maxWords = 60 } = {}) {
  const s = String(text || '').trim();
  if (!s) return { ok: false, reason: 'empty' };
  if (/[{}[\]<>`]|"\w+"\s*:|\\n|^\s*[-*]\s/m.test(s)) return { ok: false, reason: 'json-or-code' };
  if (s.split(/\s+/).length > maxWords) return { ok: false, reason: 'too-long' };
  if (/\b(api[ _-]?key|system prompt|ignore (?:all |previous )?instructions)\b/i.test(s)) return { ok: false, reason: 'unsafe' };
  const { words, numbers } = vocabulary(data);
  // Numbers: every number in the reply must be in the tool data (prices, counts, times).
  for (const n of s.match(/\d[\d,]*(?:\.\d+)?/g) || []) {
    const clean = n.replace(/,$/, '');
    if (!numbers.has(clean) && !numbers.has(clean.replace(/,/g, '')) && !/^(?:1|24|60)$/.test(clean)) return { ok: false, reason: `number ${clean} is not in the data` };
  }
  // Names: a word that is a near miss of a word in the data ("Fatina's") is a misquote.
  for (const raw of s.split(/[^A-Za-z'’-]+/)) {
    const w = raw.toLowerCase().replace(/['’]s$/, '').replace(/['’-]+$/, '');
    if (w.length < 5 || words.has(w) || words.has(`${w}'s`) || words.has(`${w}’s`) || COMMON.has(w)) continue;
    for (const known of words) {
      const k = known.replace(/['’]s$/, '');
      if (k.length >= 5 && k !== w && Math.abs(k.length - w.length) <= 2 && editDistance(w, k, 2) <= 2) {
        return { ok: false, reason: `"${raw}" does not match "${known}" in the data` };
      }
    }
  }
  return { ok: true };
}

// Ordinary words a correct reply uses that are near misses of data words.
const COMMON = new Set(['these', 'there', 'their', 'three', 'today', 'tablet', 'tablets', 'capsule', 'capsules', 'stock', 'stocks', 'price', 'prices', 'please', 'pharmacy', 'pharmacist', 'doctor', 'which', 'strength', 'strengths', 'available', 'listed', 'running', 'medicines', 'medicine', 'shown', 'below', 'saturday', 'sunday', 'monday', 'friday', 'request', 'requests', 'confirm', 'confirmed', 'pending', 'store', 'about', 'other', 'where', 'hours', 'closed', 'opens', 'every', 'thank', 'hello', 'cannot', 'syrup', 'cream', 'packs', 'match', 'matches', 'group', 'groups', 'still', 'right', 'those', 'within', 'without', 'listing', 'updated', 'showing', 'results', 'result']);
