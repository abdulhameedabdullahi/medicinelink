// The pharmacy chat (B1–B4): every question in the brief, the answer shape built from tool
// data, and the reply guard that replaces a model's reply when it has JSON, code, or names
// and numbers the tool data does not have. Uses Fatima's Chemist's built stock (sample data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  classify, parseHold, stockSentence, summarySentence, storeSentence, guardReply, ADVICE_REPLY, priceText, showingResultsFor,
} from '../pharmacy-kit/template/js/chat-core.js';
import { stockAnswer, stockSummary, searchStock, parseMedicineQuery } from '../pharmacy-kit/template/js/stock-actions.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'));
const stock = read('../pharmacy-kit/hosts/kano/fatimas-chemist/stock.json');
const profile = read('../pharmacy-kit/hosts/kano/fatimas-chemist/profile.json');
const known = read('../pharmacy-kit/hosts/kano/data/medicine-names.json').names;
const words = (s) => s.trim().split(/\s+/).length;

test('B3: every question in the brief goes to the right kind of answer', () => {
  const cases = {
    'How many medicines do you have?': 'summary',
    'How many products do you have?': 'summary',
    'How many products are left?': 'summary',
    'Do you have paracetamol?': 'stock',
    'paracetamool': 'stock',
    'amlodipin 5mg': 'stock',
    'Where are you?': 'store',
    'When do you open?': 'store',
    'Hold 2 for me till 5pm': 'hold',
    'What can I take instead of amlodipine?': 'advice',
    'How much should I take?': 'advice',
    'hello': 'greeting',
  };
  for (const [q, kind] of Object.entries(cases)) assert.equal(classify(q), kind, q);
});

test('"How many medicines do you have?" → a summary from the list, within 60 words', () => {
  const s = stockSummary(stock, profile);
  assert.equal(s.listed, stock.items.length);
  assert.ok(s.listed >= 40 && s.listed <= 80);
  assert.equal(s.in_stock + s.few_left + s.out_of_stock, s.listed);
  assert.ok(s.categories.length > 1 && s.categories.every((c) => c.name && c.listed > 0));
  assert.equal(s.units_in_stock, undefined, 'no exact quantities when show_quantity is off');
  const text = summarySentence(s);
  assert.match(text, new RegExp(`^We list ${s.listed} medicines; ${s.in_stock} in stock`));
  assert.ok(words(text) < 60);
});

test('stock summary respects the privacy settings', () => {
  const cats = stockSummary({ ...stock, privacy: { listing: 'categories' } }, profile);
  assert.equal(cats.in_stock, undefined);
  assert.equal(typeof cats.available, 'number');
  const qty = stockSummary({ ...stock, privacy: { show_quantity: true }, items: [{ medicine_name: 'Amlodipine', availability: 'few', quantity: 4 }] }, profile);
  assert.equal(qty.units_in_stock, 4);
});

test('"Do you have paracetamol?" → the matches; asks which strength only when they differ', () => {
  const r = stockAnswer(stock, profile, { medicine: 'paracetamol' }, known);
  assert.ok(r.found && r.items.length >= 1);
  assert.ok(r.items.every((i) => /paracetamol/i.test(i.medicine_name)));
  const strengths = new Set(r.items.map((i) => i.strength));
  const text = stockSentence(r, 'Do you have paracetamol?');
  if (strengths.size > 1) assert.match(text, /Which strength do you need\?/);
  else assert.doesNotMatch(text, /Which strength/);
  assert.doesNotMatch(text, /[{}[\]]/);
});

test('misspellings: "paracetamool" and "amlodipin" say "Showing results for …"', () => {
  const a = stockAnswer(stock, profile, { medicine: 'paracetamool' }, known);
  assert.equal(a.showing_results_for, 'Paracetamol');
  assert.match(stockSentence(a), /^Showing results for Paracetamol\./);
  const b = stockAnswer(stock, profile, { medicine: 'amlodipin', strength: '5 mg' }, known);
  assert.equal(b.showing_results_for, 'Amlodipine');
  assert.ok(b.found && b.items.every((i) => i.strength === '5 mg'));
});

test('a strength never matches a longer one: "5 mg" is not "15 mg"', () => {
  const items = [{ medicine_name: 'Amlodipine', strength: '15 mg', form: 'tablet', availability: 'plenty' }, { medicine_name: 'Amlodipine', strength: '5 mg/40 mg', form: 'tablet', availability: 'few' }];
  assert.deepEqual(searchStock(items, 'amlodipine', '5 mg').items.map((i) => i.strength), ['5 mg/40 mg']);
  assert.equal(parseMedicineQuery('Do you have amlodipine 5mg tablets?').strength.replace(/\s/g, ''), '5mg');
});

test('unknown medicine → "We don\'t list that. Try searching other pharmacies on MedicineLink"', () => {
  const r = stockAnswer(stock, profile, { medicine: 'unobtainium' }, known);
  assert.equal(r.found, false);
  assert.equal(stockSentence(r, 'Do you have unobtainium?'), "We don't list Unobtainium. Try searching other pharmacies on MedicineLink.");
});

test('"Where are you / when do you open?" → address, hours and phone', () => {
  const text = storeSentence(profile);
  assert.ok(text.includes(profile.address));
  assert.match(text, /Open (24 hours|Monday to Saturday)/);
  assert.ok(text.includes(profile.phone));
});

test('"Hold 2 for me till 5pm" → quantity 2, pick up 5 pm Lagos time', () => {
  const now = new Date('2026-12-31T09:00:00Z'); // 10:00 in Lagos
  const h = parseHold('Hold 2 for me till 5pm', now);
  assert.equal(h.quantity, 2);
  assert.equal(h.pick_up_by, '2026-12-31T16:00:00.000Z');
  assert.equal(parseHold('please keep two packs of amlodipine 5 mg until 4:30 pm', now).quantity, 2);
  assert.equal(parseHold('hold amlodipine for me in 2 hours', now).pick_up_by, '2026-12-31T11:00:00.000Z');
});

test('medical advice → a polite refusal that refers to a pharmacist or doctor', () => {
  assert.match(ADVICE_REPLY, /pharmacist or doctor/);
  assert.doesNotMatch(ADVICE_REPLY, /\d+\s*mg/);
});

test('price follows the privacy setting', () => {
  assert.equal(priceText({ price_policy: 'hidden', price_ngn: 900 }), 'Price on request');
  assert.match(priceText({ price_policy: 'range', price_range: '₦1,000–2,000' }), /₦1,000–2,000/);
  assert.equal(priceText({ price_ngn: 1500 }), '₦1,500');
});

test('B1 reply guard: JSON, code, wrong names, wrong numbers and long replies are replaced', () => {
  const r = stockAnswer(stock, profile, { medicine: 'paracetamol', strength: '500 mg' }, known);
  const item = r.items[0];
  const good = `Yes, Fatima's Chemist has ${item.medicine_name} ${item.strength} ${item.form}s.`;
  assert.equal(guardReply(good, r).ok, true, guardReply(good, r).reason);
  const bad = {
    json: JSON.stringify(r),
    braces: 'Here you go: {"found": true}',
    code: '```json\n{}\n```',
    misspelt_pharmacy: "Yes, Fatina's Chemist has it.",
    misspelt_medicine: `Yes, we have Paracetamil ${item.strength}.`,
    invented_price: 'Yes, it costs ₦987654.',
    too_long: `Yes. ${'We have it in stock today. '.repeat(15)}`,
  };
  for (const [name, text] of Object.entries(bad)) assert.equal(guardReply(text, r).ok, false, name);
});

test('misspelling the model corrected itself: the page still says "Showing results for …"', () => {
  // The model called get_stock with "paracetamol", so the tool saw no misspelling.
  const r = stockAnswer(stock, profile, { medicine: 'paracetamol' }, known);
  assert.equal(r.showing_results_for, undefined);
  assert.equal(showingResultsFor('Do you have paracetamool?', r.items), 'Paracetamol');
  assert.equal(showingResultsFor('amlodipin 5mg', stockAnswer(stock, profile, { medicine: 'amlodipine', strength: '5 mg' }, known).items), 'Amlodipine');
  // Spelled right, or the brand name: nothing to say.
  assert.equal(showingResultsFor('Do you have paracetamol?', r.items), null);
  assert.equal(showingResultsFor('Do you have paracetamol 500 mg tablets?', r.items), null);
  assert.equal(showingResultsFor('anything', []), null);
});
