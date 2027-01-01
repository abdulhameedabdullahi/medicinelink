// "Ask <pharmacy>": the chat on the pharmacy's own page.
//
// The runtime runs this pharmacy's network in the page (site.js boots it, hidden). This
// file is the chat people see. It never shows a tool's raw output or JSON: stock comes back
// as cards built from the tool's own data, with one short sentence. The model's sentence is
// kept only if the reply guard passes (chat-core.js); otherwise a fixed sentence built from
// the same data is shown, and the runtime trace notes "Reply corrected".
//
// Questions about doses or alternatives are answered here without a model call.

import {
  classify, parseHold, guardReply, stockSentence, summarySentence, showingResultsFor, storeSentence, itemLabel, priceText, ageText,
  AVAILABILITY, ADVICE_REPLY, GREETING_REPLY, OFFTOPIC_REPLY,
} from './chat-core.js';
import { readActions, parseMedicineQuery } from './stock-actions.js';
import { HOLD_ID_RE, holdStatusText } from './hold-status.js';

const BASE = new URL('../', import.meta.url);
const $ = (id) => document.getElementById(id);
const log = $('chat-log');
const form = $('chat-form');
const input = $('chat-input');
const sendBtn = $('chat-send');
const MEDICINELINK = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:8000/' : 'https://medicinelink.netlify.app/';
const CHECKER = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:8004/' : 'https://ml-checker.netlify.app/';
const BUSY_RE = /very busy|try again in a (?:minute|moment)/i;

let profile = null;
let config = null;
let busy = false;
let turnData = {}; // tool results seen during the current turn
const local = Object.fromEntries(readActions(BASE).map((a) => [a.name, a]));

// The page's own actions report their results here (site-actions.js).
document.addEventListener('ml-tool-result', (e) => {
  const { name, result } = e.detail || {};
  if (name && result && typeof result === 'object') turnData[name] = result;
});

const isPharmacist = () => { try { return localStorage.getItem('ml_view') === 'pharmacist'; } catch { return false; } };

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}

function note(kind, detail) {
  try { window.__nsweb?.trace?.note?.(kind, { origin: location.host, ...detail }); } catch { /* trace is optional */ }
  console.info(`[chat] ${kind}`, detail);
}

function scrollDown() { log.scrollTop = log.scrollHeight; }

function bubble(who, ...children) {
  const b = el('div', { class: `chat-msg chat-msg--${who}` }, ...children);
  log.append(b);
  scrollDown();
  return b;
}
const say = (text, ...extra) => bubble('bot', el('p', { class: 'chat-text', text }), ...extra);

// ── Cards built from tool data ──────────────────────────────────────────────

function stockCard(item, r) {
  const avail = AVAILABILITY[item.availability] || 'Not listed';
  const tone = item.availability === 'plenty' ? 'ok' : item.availability === 'few' ? 'warn' : 'neutral';
  const canHold = item.availability === 'plenty' || item.availability === 'few';
  const age = ageText(r.last_updated);
  const hold = canHold ? el('button', { type: 'button', class: 'btn btn--primary btn--sm chat-hold', 'data-item': itemLabel(item) }, 'Ask to hold') : null;
  hold?.addEventListener('click', () => openHoldCard({ item: itemLabel(item), quantity: 1 }));
  return el('article', { class: 'chat-card', 'aria-label': itemLabel(item) },
    el('div', { class: 'chat-card-top' },
      el('p', { class: 'chat-card-name' }, item.medicine_name, item.brand ? el('small', { text: ` (${item.brand})` }) : null),
      el('span', { class: `stock-badge stock-badge--${tone}`, text: avail })),
    el('p', { class: 'chat-card-meta', text: [item.strength, item.form].filter(Boolean).join(' · ') }),
    el('p', { class: 'chat-card-price', text: priceText(item) }),
    el('div', { class: 'chat-card-pills' },
      item.prescription_only ? el('span', { class: 'pill pill--rx', text: 'Prescription needed' }) : null,
      item.nafdac_number ? el('a', { class: 'pill pill--neutral', href: `${CHECKER}?q=${encodeURIComponent(item.nafdac_number)}`, target: '_blank', rel: 'noopener', text: `NAFDAC ${item.nafdac_number} · check` }) : null,
      el('span', { class: 'pill pill--neutral', text: 'Sample data' })),
    el('p', { class: 'chat-card-fresh', text: age ? `Stock updated ${age}` : 'Update time not given' }),
    hold);
}

function summaryBlock(s) {
  const rows = s.listing === 'categories'
    ? [['Medicines listed', s.listed], ['Available today', s.available]]
    : [['Medicines listed', s.listed], ['In stock', s.in_stock], ['Few left', s.few_left], ['Out today', s.out_of_stock]];
  if (s.units_in_stock !== undefined) rows.push(['Packs in stock', s.units_in_stock]);
  const box = el('div', { class: 'chat-summary' },
    el('dl', { class: 'chat-summary-grid' }, ...rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: String(v) })])),
    el('p', { class: 'chat-card-meta', text: `Groups: ${s.categories.map((c) => `${c.name} (${c.listed})`).join(', ')}` }));
  if (isPharmacist()) {
    box.append(el('a', { class: 'btn btn--primary btn--sm', href: 'dashboard.html#stock' }, 'Update stock'));
  }
  return box;
}

function storeBlock(i) {
  return el('div', { class: 'chat-summary' },
    el('div', { class: 'chat-actions' },
      el('a', { class: 'btn btn--primary btn--sm', href: `tel:${String(i.phone || '').replace(/\s/g, '')}` }, 'Call'),
      i.whatsapp ? el('a', { class: 'btn btn--ghost btn--sm', href: `https://wa.me/${String(i.whatsapp).replace(/\D/g, '')}`, target: '_blank', rel: 'noopener' }, 'WhatsApp') : null));
}

function medicineLinkLink() {
  return el('p', { class: 'chat-text' }, el('a', { href: MEDICINELINK, target: '_blank', rel: 'noopener' }, 'Search other pharmacies on MedicineLink'));
}

// ── A turn ──────────────────────────────────────────────────────────────────

const STOCK_INTENT = /\b(have|has|stock|sell|got|need|looking for|price|cost|how much is|available|any)\b/i;

/** The sentence to show: the model's if the guard passes, else the fixed one. */
function sentence(modelText, data, fixed) {
  const verdict = guardReply(modelText, data);
  if (verdict.ok) return modelText.trim();
  if (modelText && !BUSY_RE.test(modelText)) note('reply_corrected', { reason: verdict.reason, shown: 'fixed sentence from tool data' });
  return fixed;
}

async function ask(text) {
  const kind = classify(text);
  bubble('user', el('p', { class: 'chat-text', text }));
  if (kind === 'advice') { say(ADVICE_REPLY); note('advice_refused', {}); return; }
  if (kind === 'greeting') { say(GREETING_REPLY(profile?.name || 'this pharmacy')); return; }
  if (kind === 'hold') { await startHold(text); return; }

  const wait = bubble('bot', el('p', { class: 'chat-text chat-wait', text: 'Checking our stock list…' }));
  turnData = {};
  let modelText = '';
  try {
    const engine = await engineReady();
    const result = await engine.runTurn(text);
    modelText = String(result?.text || '');
  } catch (err) {
    note('turn_error', { error: String(err?.message || err).slice(0, 200) });
  }
  wait.remove();
  const data = { ...turnData };

  // The model did not call the tool this question needs: read our own list directly.
  const parsed = parseMedicineQuery(text);
  if (kind === 'summary' && !data.stock_summary) { data.stock_summary = await local.stock_summary.execute({}); note('answered_from_list', { tool: 'stock_summary' }); }
  if (kind === 'store' && !data.get_store_info) { data.get_store_info = await local.get_store_info.execute({}); note('answered_from_list', { tool: 'get_store_info' }); }
  if (kind === 'stock' && !data.get_stock && !data.stock_summary && !data.get_store_info && parsed.words.length && (STOCK_INTENT.test(text) || parsed.words.length <= 3)) {
    data.get_stock = await local.get_stock.execute({ medicine: parsed.words.join(' '), strength: parsed.strength, form: parsed.form });
    note('answered_from_list', { tool: 'get_stock' });
  }

  if (data.stock_summary) {
    // Counts are facts: always the fixed sentence ("We list 55 medicines; …"), like store info.
    say(summarySentence(data.stock_summary), summaryBlock(data.stock_summary));
  } else if (data.get_store_info) {
    // Address, hours and phone are facts: always the fixed sentence, so the hours are never left out.
    say(storeSentence(data.get_store_info), storeBlock(data.get_store_info));
  } else if (data.get_stock) {
    const r = { ...data.get_stock };
    // The visitor misspelled it but the model corrected the spelling before asking the tool.
    if (!r.showing_results_for && r.found) r.showing_results_for = showingResultsFor(text, r.items) || undefined;
    const fixed = stockSentence(r, text);
    // Several strengths of one medicine and none asked for: always the fixed sentence, which
    // asks which strength. A model's "Showing results for …" when nothing was misspelled is dropped.
    const names = new Set((r.items || []).map((i) => i.medicine_name));
    const strengths = new Set((r.items || []).map((i) => i.strength).filter(Boolean));
    const askStrength = names.size === 1 && strengths.size > 1 && !parsed.strength;
    const own = r.showing_results_for ? modelText : modelText.replace(/^\s*Showing results for [^.]*\.\s*/i, '');
    const msg = say(r.showing_results_for || !r.found || askStrength ? fixed : sentence(own, r, fixed));
    if (r.found) {
      const cards = el('div', { class: 'chat-cards' }, ...r.items.map((i) => stockCard(i, r)));
      msg.append(cards);
      if (r.more) msg.append(el('p', { class: 'chat-card-meta', text: `${r.more} more not shown. Add the strength to narrow it down.` }));
    } else {
      msg.append(medicineLinkLink());
    }
  } else if (BUSY_RE.test(modelText)) {
    say(modelText.trim());
  } else {
    say(OFFTOPIC_REPLY(profile?.name || 'this pharmacy'));
  }
}

// ── Hold requests from this chat ────────────────────────────────────────────

async function startHold(text) {
  const parsed = parseHold(text);
  const q = parseMedicineQuery(text);
  let item = null;
  if (parsed.medicine) {
    const r = await local.get_stock.execute({ medicine: parsed.medicine, strength: q.strength, form: q.form });
    const avail = (r.items || []).filter((i) => i.availability !== 'out');
    if (avail.length === 1) item = itemLabel(avail[0]);
    else if (avail.length > 1) { openHoldCard({ choices: avail.map(itemLabel), quantity: parsed.quantity, pick_up_by: parsed.pick_up_by }); return; }
    else { say(stockSentence(r, parsed.medicine), medicineLinkLink()); return; }
  }
  // No medicine named: the one shown last, if any.
  if (!item) item = [...log.querySelectorAll('.chat-hold')].pop()?.dataset.item || null;
  openHoldCard({ item, quantity: parsed.quantity, pick_up_by: parsed.pick_up_by });
}

function pickupChoices(pref) {
  const now = Date.now();
  const opts = [
    { label: 'In 1 hour', iso: new Date(now + 3600_000).toISOString() },
    { label: 'In 3 hours', iso: new Date(now + 3 * 3600_000).toISOString() },
  ];
  if (pref && !opts.some((o) => o.iso === pref)) opts.unshift({ label: `By ${timeText(pref)}`, iso: pref });
  return opts;
}
const timeText = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' });

function openHoldCard({ item = null, choices = null, quantity = 1, pick_up_by = null }) {
  const id = `h${Date.now()}`;
  let qty = quantity;
  const itemField = item
    ? el('p', { class: 'chat-card-name', text: item })
    : el('div', { class: 'form-group' },
      el('label', { class: 'form-label', for: `${id}-item` }, 'Which medicine?'),
      choices
        ? el('select', { id: `${id}-item`, class: 'form-input' }, ...choices.map((c) => el('option', { value: c, text: c })))
        : el('input', { id: `${id}-item`, class: 'form-input', type: 'text', maxlength: '100', placeholder: 'e.g. Amlodipine 5 mg tablet', required: true }));
  const qtyOut = el('span', { class: 'qty-value', 'aria-live': 'polite', text: String(qty) });
  const minus = el('button', { type: 'button', class: 'qty-btn', 'aria-label': 'One fewer' }, '−');
  const plus = el('button', { type: 'button', class: 'qty-btn', 'aria-label': 'One more' }, '+');
  minus.addEventListener('click', () => { if (qty > 1) qtyOut.textContent = String(--qty); });
  plus.addEventListener('click', () => { if (qty < 20) qtyOut.textContent = String(++qty); });
  const pick = el('select', { id: `${id}-when`, class: 'form-input' }, ...pickupChoices(pick_up_by).map((o) => el('option', { value: o.iso, text: `${o.label} (${timeText(o.iso)})` })));
  const name = el('input', { id: `${id}-name`, class: 'form-input', type: 'text', maxlength: '40', autocomplete: 'given-name', required: true });
  const err = el('p', { class: 'form-error', role: 'alert', hidden: true });
  const send = el('button', { type: 'submit', class: 'btn btn--primary btn--sm' }, 'Send request');
  const cancel = el('button', { type: 'button', class: 'btn btn--ghost btn--sm' }, 'Cancel');
  const card = el('form', { class: 'chat-card chat-holdform', 'aria-label': 'Ask the pharmacist to hold a medicine', novalidate: true },
    el('p', { class: 'chat-text', text: 'Ask the pharmacist to hold it. Nothing is paid; you pay at the pharmacy.' }),
    itemField,
    el('div', { class: 'form-group' }, el('span', { class: 'form-label', id: `${id}-q` }, 'How many packs?'),
      el('div', { class: 'qty-stepper', role: 'group', 'aria-labelledby': `${id}-q` }, minus, qtyOut, plus)),
    el('div', { class: 'form-group' }, el('label', { class: 'form-label', for: `${id}-when` }, 'Pick up by'), pick),
    el('div', { class: 'form-group' }, el('label', { class: 'form-label', for: `${id}-name` }, 'Your first name'), name),
    err,
    el('div', { class: 'chat-actions' }, send, cancel));
  cancel.addEventListener('click', () => { card.replaceWith(el('p', { class: 'chat-text', text: 'Cancelled. Nothing was sent.' })); });
  card.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const chosen = item || card.querySelector(`#${id}-item`)?.value?.trim();
    const first = name.value.trim();
    if (!chosen) { err.textContent = 'Please say which medicine.'; err.hidden = false; return; }
    if (!/^[\p{L}][\p{L}\p{M} .'’-]{0,39}$/u.test(first)) { err.textContent = 'Please type your first name (letters only).'; err.hidden = false; return; }
    send.disabled = true; cancel.disabled = true;
    await sendHold({ item: chosen, quantity: qty, pick_up_by: pick.value, first_name: first, card });
  });
  bubble('bot', card);
  (item ? name : card.querySelector(`#${id}-item`))?.focus();
}

async function sendHold({ item, quantity, pick_up_by, first_name, card }) {
  const status = el('div', { class: 'hold-progress', role: 'status', 'aria-live': 'polite' });
  card.replaceWith(status);
  renderProgress(status, { phase: 'sending', item, quantity, pick_up_by });
  turnData = {};
  let text = '';
  try {
    const engine = await engineReady();
    const result = await engine.runTurn(`Hold request: item ${item}, quantity ${quantity}, pick_up_by ${pick_up_by}.`, { slyData: { hold_first_name: first_name } });
    text = String(result?.text || '');
  } catch (err) {
    note('hold_error', { error: String(err?.message || err).slice(0, 200) });
  }
  const res = turnData.request_hold;
  const holdId = res?.hold_id || text.match(HOLD_ID_RE)?.[0] || null;
  if (!holdId) {
    const reason = res?.reason || (/declin|cancel/i.test(text) ? 'You cancelled. Nothing was sent.' : 'The request was not sent, so nothing is held. You can try again, or call us.');
    renderProgress(status, { phase: 'failed', item, quantity, reason });
    return;
  }
  renderProgress(status, { phase: 'waiting', item, quantity, pick_up_by });
  poll(status, { hold_id: holdId, item, quantity, pick_up_by });
}

function renderProgress(box, state) {
  const steps = ['Requested', 'Waiting for the pharmacist', state.phase === 'declined' ? 'Not available' : 'Held'];
  const at = { sending: 0, waiting: 1, held: 2, declined: 2, failed: -1, expired: -1 }[state.phase];
  box.dataset.phase = state.phase;
  box.replaceChildren(
    el('ol', { class: 'hold-steps', 'aria-label': 'Hold request progress' }, ...steps.map((s, i) => el('li', {
      class: `hold-step${i < at ? ' is-done' : ''}${i === at ? ' is-now' : ''}${state.phase === 'declined' && i === 2 ? ' is-no' : ''}`,
      'aria-current': i === at ? 'step' : undefined,
    }, s))),
    el('p', { class: 'chat-text', text: holdStatusText(state, profile) }));
}

async function poll(box, state) {
  let delay = 4000;
  for (;;) {
    await new Promise((r) => setTimeout(r, delay));
    try {
      const r = await fetch(`${config.holds_api}/holds/${encodeURIComponent(state.hold_id)}`, { cache: 'no-store', credentials: 'omit' });
      if (r.status === 404) { renderProgress(box, { ...state, phase: 'expired' }); return; }
      const d = await r.json();
      if (d.status === 'held') { renderProgress(box, { ...state, phase: 'held', held_until: d.held_until }); return; }
      if (d.status === 'declined') { renderProgress(box, { ...state, phase: 'declined' }); return; }
    } catch { delay = Math.min(delay * 2, 20000); }
  }
}

// ── Start ───────────────────────────────────────────────────────────────────

function engineReady() {
  return new Promise((resolve, reject) => {
    let tries = 0;
    (function wait() {
      if (window.__nsweb?.engine) { resolve(window.__nsweb.engine); return; }
      if (tries++ > 300) { reject(new Error('The assistant did not start.')); return; }
      setTimeout(wait, 100);
    }());
  });
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text || busy) return;
  busy = true; sendBtn.disabled = true; input.value = '';
  try { await ask(text); } finally { busy = false; sendBtn.disabled = false; input.focus(); }
});

document.querySelectorAll('.chat-suggest button').forEach((b) => b.addEventListener('click', () => {
  input.value = b.textContent.trim();
  form.requestSubmit();
}));

Promise.all([fetch(new URL('profile.json', BASE)).then((r) => r.json()), fetch(new URL('config.json', BASE)).then((r) => r.json())])
  .then(([p, c]) => { profile = p; config = c; })
  .catch(() => {});
