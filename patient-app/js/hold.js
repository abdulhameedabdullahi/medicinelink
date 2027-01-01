// "Ask to hold": the patient asks one pharmacy to keep a medicine aside until pick-up.
//
// 1. A short form: first name, quantity, pick-up time; WhatsApp only if wanted.
// 2. One agent turn: the coordinator hands the request to that pharmacy's network,
//    whose hold_desk calls the pharmacy's own request_hold action. The runtime opens
//    the pharmacy's own site, which shows the request and asks the visitor to confirm.
//    The first name and number travel as private context (sly_data) to that one
//    pharmacy: they are never in a model prompt.
// 3. The page polls the hold service by the request's unguessable id until the
//    pharmacist says Yes (held until …) or No.

import { addTrace } from './trace.js';
import { escapeHtml } from './results.js';

export const TZ = 'Africa/Lagos'; // Nigeria (WAT, UTC+1): the same in every place
const POLL_MS = 4000;
const STORE_KEY = 'ml_active_hold';

const $ = (id) => document.getElementById(id);

export function kanoTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ });
}
function kanoHour(date) {
  return Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TZ }).format(date));
}
/** The three pick-up choices, as ISO times. "Today" (by 8 pm) only before 7 pm. */
export function pickupPresets(now = new Date()) {
  const presets = [
    { id: 'p1h', label: 'In 1 hour', iso: new Date(now.getTime() + 3600_000).toISOString() },
    { id: 'p3h', label: 'In 3 hours', iso: new Date(now.getTime() + 3 * 3600_000).toISOString() },
  ];
  // "Today, by 8 pm" only when it is clearly later than "In 3 hours".
  const day = now.toLocaleDateString('en-CA', { timeZone: TZ });
  const eightPm = new Date(`${day}T20:00:00+01:00`);
  if (eightPm.getTime() - now.getTime() > 3.5 * 3600_000) {
    presets.push({ id: 'ptoday', label: 'Today, by 8 pm', iso: eightPm.toISOString() });
  }
  return presets;
}

const FIRST_NAME_RE = /^[\p{L}][\p{L}\p{M} .'’-]{0,39}$/u;
export function validFirstName(s) { return FIRST_NAME_RE.test(String(s || '').trim()); }
export function cleanWhatsapp(s) {
  const d = String(s || '').replace(/[\s()-]/g, '');
  return /^\+?[0-9]{8,15}$/.test(d) ? d : null;
}

const HOLD_ID_RE = /\bh_[A-Za-z0-9_-]{22}\b/;
export function holdIdIn(text) { return String(text || '').match(HOLD_ID_RE)?.[0] || null; }

let ctx = null; // { getRows, peers, holdsApi }
let active = null; // the request being shown
let pollTimer = null;
let formRow = null;
let qty = 1;

// ── The form ────────────────────────────────────────────────────────────────

function itemText(row) {
  return [row.medicine_name, row.strength, row.form].filter(Boolean).join(' ');
}

function openForm(row) {
  formRow = row;
  qty = 1;
  $('hold-title').textContent = `Ask ${row.pharmacy_name} to hold it`;
  $('hold-item').textContent = itemText(row);
  $('hold-qty').textContent = '1';
  $('hold-error').hidden = true;
  const box = $('hold-presets');
  box.replaceChildren(...pickupPresets().map((p, i) => {
    const label = document.createElement('label');
    label.className = 'hold-preset';
    const input = document.createElement('input');
    input.type = 'radio'; input.name = 'pickup'; input.value = p.iso; input.id = p.id;
    if (i === 1) input.checked = true;
    const span = document.createElement('span');
    span.textContent = `${p.label} (${kanoTime(p.iso)})`;
    label.append(input, span);
    return label;
  }));
  $('hold-wa-toggle').checked = false;
  $('hold-wa-row').hidden = true;
  $('hold-wa').value = '';
  $('hold-rx').hidden = !row.prescription_only;
  $('hold-overlay').classList.remove('hidden');
  $('hold-name').focus();
}
function closeForm() { $('hold-overlay').classList.add('hidden'); }

function submitForm(e) {
  e.preventDefault();
  const err = $('hold-error');
  const name = $('hold-name').value.trim();
  const pickup = document.querySelector('input[name="pickup"]:checked')?.value;
  let wa = null;
  if (!validFirstName(name)) { err.textContent = 'Please type your first name (letters only).'; err.hidden = false; return; }
  if (!pickup) { err.textContent = 'Please choose when you will pick it up.'; err.hidden = false; return; }
  if ($('hold-wa-toggle').checked) {
    wa = cleanWhatsapp($('hold-wa').value);
    if (!wa) { err.textContent = 'That WhatsApp number does not look right. Leave it out if you like.'; err.hidden = false; return; }
  }
  closeForm();
  sendHold({ row: formRow, firstName: name, quantity: qty, pickUpBy: pickup, whatsapp: wa });
}

// ── Asking to open the pharmacy's own site (the runtime's action window) ─────

/** setActionWindowPrompt hook: ask in CARE style, then open the window in the click. */
export function actionWindowPrompt({ url, origin, brand, signal }) {
  return new Promise((resolve, reject) => {
    const overlay = $('confirm-site-overlay');
    const name = active?.pharmacy || brand || origin;
    $('confirm-site-title').textContent = `Confirm on the website of ${name}`;
    $('confirm-site-origin').textContent = origin;
    $('confirm-site-error').hidden = true;
    overlay.classList.remove('hidden');
    const done = () => { overlay.classList.add('hidden'); cleanup(); };
    const go = () => {
      const popup = window.open(url, 'ml-hold-confirm', 'popup,width=560,height=700');
      if (!popup) { $('confirm-site-error').hidden = false; return; }
      addTrace({ type: 'action-window', origin, purpose: 'hold request confirmation on the pharmacy\'s own site' });
      done(); resolve(popup);
    };
    const cancel = () => { done(); reject(new Error('Action window cancelled; action not started.')); };
    const onAbort = () => cancel();
    const yes = $('btn-confirm-site'); const no = $('btn-cancel-site');
    yes.addEventListener('click', go); no.addEventListener('click', cancel);
    signal?.addEventListener('abort', onAbort, { once: true });
    function cleanup() { yes.removeEventListener('click', go); no.removeEventListener('click', cancel); signal?.removeEventListener('abort', onAbort); }
    yes.focus();
  });
}

// ── The request ─────────────────────────────────────────────────────────────

function holdMessage({ row, quantity, pickUpBy, slot }) {
  return `HOLD REQUEST for ${row.pharmacy_name} (${slot}). Item: ${itemText(row)}. Quantity: ${quantity}. pick_up_by: ${pickUpBy}.`;
}

async function sendHold({ row, firstName, quantity, pickUpBy, whatsapp }) {
  const engine = window.__nsweb?.engine;
  const peer = ctx.peers.find((p) => p.label === row.pharmacy_name);
  if (!engine || !peer) { show({ phase: 'failed', pharmacy: row.pharmacy_name, reason: 'This pharmacy is not one MedicineLink can reach.' }); return; }
  active = { phase: 'sending', pharmacy: row.pharmacy_name, slot: peer.slot, item: itemText(row), quantity, pick_up_by: pickUpBy, prescription_only: !!row.prescription_only, address: row.pharmacy_address || '', phone: row.pharmacy_phone || '' };
  show(active);
  addTrace({ type: 'hold-start', origin: peer.origin, purpose: `${itemText(row)} × ${quantity}, pick up by ${kanoTime(pickUpBy)} (first name sent as private context only)` });

  // The hold id comes from the action's own result, read off the runtime's trace, not
  // from model text. The model's text is only a fallback.
  let holdId = null;
  const trace = window.__nsweb?.trace;
  const onEvent = (e) => {
    const ev = e.detail;
    if (ev?.kind === 'tool' && ev.phase === 'end' && /request_hold$/.test(String(ev.tool || ''))) {
      holdId = holdId || holdIdIn(ev.resultPreview);
    }
  };
  trace?.addEventListener('event', onEvent);
  let text = '';
  try {
    const result = await engine.runTurn(holdMessage({ row, quantity, pickUpBy, slot: peer.slot }), {
      slyData: { hold_first_name: firstName, ...(whatsapp ? { hold_whatsapp: whatsapp } : {}) },
    });
    text = String(result?.text || '');
  } catch (err) {
    addTrace({ type: 'hold-error', origin: peer.origin, error: String(err?.message || err) });
  } finally {
    trace?.removeEventListener('event', onEvent);
  }
  holdId = holdId || holdIdIn(text);
  if (!holdId) {
    const declined = /declin|cancel/i.test(text);
    show({ ...active, phase: 'failed', reason: declined ? 'You cancelled. Nothing was sent.' : 'The request was not sent, so nothing is held. You can try again, or call the pharmacy.' });
    addTrace({ type: 'hold-not-sent', origin: peer.origin });
    return;
  }
  active = { ...active, phase: 'waiting', hold_id: holdId, sent_at: new Date().toISOString() };
  save();
  addTrace({ type: 'hold-sent', origin: peer.origin, purpose: 'waiting for the pharmacist' });
  show(active);
  poll();
}

async function poll() {
  clearTimeout(pollTimer);
  if (!active?.hold_id) return;
  try {
    const res = await fetch(`${ctx.holdsApi}/holds/${encodeURIComponent(active.hold_id)}`, { cache: 'no-store', credentials: 'omit' });
    if (res.status === 404) { active = { ...active, phase: 'expired' }; save(); show(active); return; }
    const data = await res.json();
    if (data.status === 'held') {
      active = { ...active, phase: 'held', held_until: data.held_until };
      addTrace({ type: 'hold-confirmed', origin: active.pharmacy, purpose: `held until ${kanoTime(data.held_until)}` });
      save(); show(active); return;
    }
    if (data.status === 'declined') {
      active = { ...active, phase: 'declined' };
      addTrace({ type: 'hold-declined', origin: active.pharmacy });
      save(); show(active); return;
    }
  } catch { /* offline for a moment: keep waiting */ }
  pollTimer = setTimeout(poll, POLL_MS);
}

const HOLDS_KEY = 'ml_holds'; // this browser's recent requests, for the Holds view
function save() {
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(active));
    if (active?.hold_id) {
      const list = listHolds().filter((h) => h.hold_id !== active.hold_id);
      const { hold_id, pharmacy, item, quantity, pick_up_by, held_until, phase, address, prescription_only, sent_at } = active;
      list.unshift({ hold_id, pharmacy, item, quantity, pick_up_by, held_until, phase, address, prescription_only, created: sent_at || new Date().toISOString() });
      localStorage.setItem(HOLDS_KEY, JSON.stringify(list.slice(0, 10)));
      window.dispatchEvent(new Event('ml-hold-saved'));
    }
  } catch {}
}

/** Recent requests made in this browser (newest first). Stored only here. */
export function listHolds() {
  try { const v = JSON.parse(localStorage.getItem(HOLDS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** Refresh one stored request's status from the hold service (by its id only). */
export async function refreshHold(h, holdsApi = ctx?.holdsApi) {
  if (!holdsApi || !h?.hold_id || ['declined', 'expired'].includes(h.phase)) return h;
  try {
    const res = await fetch(`${holdsApi}/holds/${encodeURIComponent(h.hold_id)}`, { cache: 'no-store', credentials: 'omit' });
    const next = res.status === 404 ? { ...h, phase: 'expired' }
      : await res.json().then((d) => (d.status === 'held' ? { ...h, phase: 'held', held_until: d.held_until } : d.status === 'declined' ? { ...h, phase: 'declined' } : h));
    const list = listHolds().map((x) => (x.hold_id === h.hold_id ? next : x));
    localStorage.setItem(HOLDS_KEY, JSON.stringify(list));
    return next;
  } catch { return h; }
}

/** The three steps of a request, and which one it is at. */
export function progressSteps(phase) {
  const end = phase === 'declined' ? 'Not available' : phase === 'expired' ? 'Expired' : 'Held';
  const at = { sending: 0, waiting: 1, held: 2, declined: 2, expired: 2 }[phase] ?? 0;
  const bad = phase === 'declined' || phase === 'expired';
  return [['Requested', 0], ['Waiting for pharmacist', 1], [end, 2]].map(([label, i]) => ({
    label, state: i < at ? 'done' : i === at ? (bad ? 'no' : (phase === 'held' ? 'done' : 'now')) : 'todo',
  }));
}
export function progressHtml(phase) {
  return `<ol class="hold-steps" aria-label="Request progress">${progressSteps(phase).map((s) => `<li class="hold-step is-${s.state}"${s.state === 'now' ? ' aria-current="step"' : ''}>${escapeHtml(s.label)}</li>`).join('')}</ol>`;
}

// ── The status card ─────────────────────────────────────────────────────────

function nextPharmacy() {
  const rows = ctx.getRows() || [];
  return rows.find((r) => r.pharmacy_name !== active?.pharmacy && (r.availability === 'plenty' || r.availability === 'few')) || null;
}

export function show(state) {
  const panel = $('hold-panel');
  if (!state) { panel.hidden = true; return; }
  panel.hidden = false;
  panel.dataset.phase = state.phase;
  const p = escapeHtml(state.pharmacy);
  const item = escapeHtml(`${state.item}, quantity ${state.quantity}`);
  let html = '';
  if (state.phase === 'sending') {
    html = `<div class="hold-spinner" aria-hidden="true"></div>
      <div><p class="hold-h">Sending your request to ${p}…</p>
      <p class="hold-sub">${item}. ${p}'s own site will open so you can check and confirm it.</p>
      <p class="hold-next"><b>Next:</b> check the details in the window that opens and press Confirm.</p></div>`;
  } else if (state.phase === 'waiting') {
    html = `<div class="hold-spinner" aria-hidden="true"></div>
      <div><p class="hold-h">Waiting for ${p} to confirm…</p>
      <p class="hold-sub">${item} · pick up by ${escapeHtml(kanoTime(state.pick_up_by))}. The pharmacist will answer Yes or No. You can keep this page open.</p>
      <p class="hold-next"><b>Next:</b> wait here. Don't go yet: nothing is held until the pharmacist says yes.</p>
      <p class="hold-sub hold-demo">Demo: use <b>View as: Pharmacist</b> at the top to answer it. <span class="pill pill--neutral">Sample data</span></p></div>`;
  } else if (state.phase === 'held') {
    html = `<div class="hold-icon hold-icon--ok" aria-hidden="true"><svg width="20" height="20"><use href="#i-check"/></svg></div>
      <div><p class="hold-h">Held for you until ${escapeHtml(kanoTime(state.held_until))}</p>
      <p class="hold-sub">${p} confirmed: ${item}.${state.address ? ` Address: ${escapeHtml(state.address)}.` : ''}</p>
      <p class="hold-next"><b>Next:</b> go before ${escapeHtml(kanoTime(state.held_until))}.${state.prescription_only ? ' Bring your prescription.' : ''} You pay at the pharmacy.</p></div>`;
  } else if (state.phase === 'declined') {
    const next = nextPharmacy();
    html = `<div class="hold-icon hold-icon--no" aria-hidden="true">!</div>
      <div><p class="hold-h">Not available at ${p}${next ? ` — try ${escapeHtml(next.pharmacy_name)}` : ''}</p>
      <p class="hold-sub">${p} could not hold it.${next ? '' : ' No other pharmacy in your results has it today.'}</p>
      <p class="hold-next"><b>Next:</b> ${next ? 'ask the next pharmacy below.' : 'try another area, or call a pharmacy.'}</p>
      ${next ? `<button type="button" class="btn btn--primary btn--sm" id="btn-hold-next">Ask ${escapeHtml(next.pharmacy_name)} to hold it</button>` : ''}</div>`;
  } else if (state.phase === 'expired') {
    html = `<div class="hold-icon hold-icon--no" aria-hidden="true">!</div><div><p class="hold-h">This request has expired</p><p class="hold-sub">Requests are deleted after 24 hours.</p></div>`;
  } else {
    html = `<div class="hold-icon hold-icon--no" aria-hidden="true">!</div>
      <div><p class="hold-h">Request not sent</p><p class="hold-sub">${escapeHtml(state.reason || 'Nothing was held.')}</p>
      <button type="button" class="btn-trace-link">Details</button></div>`;
  }
  panel.innerHTML = `${['failed'].includes(state.phase) ? '' : progressHtml(state.phase)}<div class="hold-panel-in">${html}</div>
    ${['held', 'declined', 'failed', 'expired'].includes(state.phase) ? '<button type="button" class="hold-dismiss" id="btn-hold-dismiss" aria-label="Dismiss"><svg width="16" height="16" aria-hidden="true"><use href="#i-x"/></svg></button>' : ''}`;
  $('btn-hold-next')?.addEventListener('click', () => openForm(nextPharmacy()));
  $('btn-hold-dismiss')?.addEventListener('click', () => { active = null; sessionStorage.removeItem(STORE_KEY); show(null); });
  if (['held', 'declined'].includes(state.phase)) panel.focus?.({ preventScroll: true });
  if (state.phase !== 'sending') panel.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** The pharmacy the pharmacist view should open: the one asked last, else the first. */
export function pharmacistTarget() {
  const slot = active?.slot;
  return ctx?.peers.find((p) => p.slot === slot) || ctx?.peers.find((p) => p.pharmacy) || null;
}

export function initHold(options) {
  ctx = options;
  $('hold-form').addEventListener('submit', submitForm);
  $('hold-form').addEventListener('input', () => { $('hold-error').hidden = true; });
  $('btn-cancel-hold').addEventListener('click', closeForm);
  $('hold-overlay').addEventListener('click', (e) => { if (e.target.id === 'hold-overlay') closeForm(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('hold-overlay').classList.contains('hidden')) closeForm(); });
  $('btn-hold-qty-down').addEventListener('click', () => { if (qty > 1) $('hold-qty').textContent = String(--qty); });
  $('btn-hold-qty-up').addEventListener('click', () => { if (qty < 20) $('hold-qty').textContent = String(++qty); });
  $('hold-wa-toggle').addEventListener('change', (e) => { $('hold-wa-row').hidden = !e.target.checked; if (e.target.checked) $('hold-wa').focus(); });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-hold');
    if (!btn || btn.disabled) return;
    const row = (ctx.getRows() || [])[Number(btn.dataset.index)];
    if (row) openForm(row);
  });
  // Resume a request after a reload.
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null');
    if (saved?.hold_id) { active = saved; show(active); if (active.phase === 'waiting') poll(); }
  } catch {}
}
