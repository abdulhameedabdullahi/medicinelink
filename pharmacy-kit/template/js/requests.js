// The pharmacist's Requests screen: hold requests waiting for a Yes or No.
// Every value from a request is placed with textContent, never as HTML.
// The PIN stays in this page's memory only and goes only to the hold service.

const TZ = 'Africa/Lagos'; // Nigeria time (WAT, UTC+1, no daylight saving): the same in every place
const POLL_MS = 5000;

const $ = (id) => document.getElementById(id);

let api = '';
let pharmacyId = '';
let pharmacyName = '';
let getPin = () => '';
let onCount = () => {};
let timer = null;
let seen = new Set();
let pendingList, doneList, pendingEmpty, doneEmpty, liveEl;

export function timeText(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ }).replace(/\s/g, ' ');
}
function dayText(iso) {
  const d = new Date(iso);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  return d.toLocaleDateString('en-CA', { timeZone: TZ }) === today ? 'today' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
}
/** "18:00" in Kano on the same Kano day as `iso`, as an ISO string with +01:00. */
export function kanoTimeOnDayOf(iso, hhmm) {
  const day = new Date(iso).toLocaleDateString('en-CA', { timeZone: TZ });
  return new Date(`${day}T${hhmm}:00+01:00`).toISOString();
}
function hhmmOf(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
}

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const c of children) if (c) n.append(c);
  return n;
}

async function apiFetch(path, init = {}) {
  const res = await fetch(`${api}${path}`, {
    ...init,
    credentials: 'omit',
    cache: 'no-store',
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), 'X-ML-Pin': getPin(), ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

function waLink(h, decision) {
  if (!h.whatsapp) return null;
  const digits = h.whatsapp.replace(/\D/g, '');
  const text = decision === 'held'
    ? `Hello ${h.first_name}, ${pharmacyName} has put aside ${h.item} × ${h.quantity} for you until ${timeText(h.held_until)}.`
    : `Hello ${h.first_name}, sorry — ${pharmacyName} cannot hold ${h.item} for you today.`;
  return el('a', { class: 'rq-wa', href: `https://wa.me/${digits}?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener' }, `Tell ${h.first_name} on WhatsApp`);
}

function pendingCard(h) {
  const isNew = !seen.has(h.hold_id);
  const untilId = `until-${h.hold_id}`;
  const until = el('input', { id: untilId, type: 'time', value: hhmmOf(h.pick_up_by), 'aria-describedby': `${untilId}-hint` });
  const yes = el('button', { type: 'button', class: 'rq-yes' }, 'Yes, hold it');
  const no = el('button', { type: 'button', class: 'rq-no' }, 'No');
  const msg = el('p', { class: 'rq-error', role: 'alert', hidden: '' });
  const card = el('article', { class: `rq-card${isNew ? ' rq-card--new' : ''}`, 'data-hold-id': h.hold_id, 'aria-label': `Request from ${h.first_name}` },
    el('p', { class: 'rq-item', text: `${h.item} × ${h.quantity}` }),
    el('p', { class: 'rq-who' }, el('b', { text: h.first_name }), ` will pick up by ${timeText(h.pick_up_by)} ${dayText(h.pick_up_by)}`),
    el('div', { class: 'rq-until' },
      el('label', { for: untilId, text: 'Held until' }), until,
      el('span', { id: `${untilId}-hint`, class: 'rq-note', text: '(optional, Nigeria time)' })),
    el('div', { class: 'rq-actions' }, yes, no),
    msg);
  const decide = async (decision) => {
    yes.disabled = no.disabled = true;
    msg.hidden = true;
    const body = { decision };
    if (decision === 'hold' && until.value) body.held_until = kanoTimeOnDayOf(h.pick_up_by, until.value);
    const { res, data } = await apiFetch(`/holds/${encodeURIComponent(h.hold_id)}/decision`, { method: 'POST', body: JSON.stringify(body) });
    if (!res.ok) {
      msg.textContent = data.message || `Could not save (${res.status}).`;
      msg.hidden = false;
      yes.disabled = no.disabled = false;
      return;
    }
    await refresh();
  };
  yes.addEventListener('click', () => decide('hold'));
  no.addEventListener('click', () => decide('decline'));
  return card;
}

function doneCard(h) {
  const status = h.status === 'held'
    ? el('span', { class: 'rq-status rq-status--held', text: `Held until ${timeText(h.held_until)}` })
    : el('span', { class: 'rq-status rq-status--declined', text: 'Declined' });
  return el('article', { class: 'rq-card', 'data-hold-id': h.hold_id },
    el('p', { class: 'rq-item', text: `${h.item} × ${h.quantity}` }),
    el('p', { class: 'rq-who' }, el('b', { text: h.first_name }), ' · ', status),
    waLink(h, h.status));
}

async function refresh() {
  const { res, data } = await apiFetch(`/pharmacies/${encodeURIComponent(pharmacyId)}/holds`);
  if (!res.ok) {
    stop();
    return { ok: false, status: res.status, message: data.message || `Could not open requests (${res.status}).` };
  }
  const holds = data.holds || [];
  const pending = holds.filter((h) => h.status === 'pending');
  const done = holds.filter((h) => h.status !== 'pending');
  // Keep a card the pharmacist is typing in; replace the rest.
  const focusedId = document.activeElement?.closest?.('[data-hold-id]')?.dataset.holdId;
  const keep = focusedId && pendingList.querySelector(`[data-hold-id="${CSS.escape(focusedId)}"]`);
  pendingList.replaceChildren(...pending.map((h) => (keep && h.hold_id === focusedId ? keep : pendingCard(h))));
  doneList.replaceChildren(...done.map(doneCard));
  pending.forEach((h) => seen.add(h.hold_id));
  pendingEmpty.hidden = pending.length > 0;
  if (doneEmpty) doneEmpty.hidden = done.length > 0;
  onCount(pending.length);
  liveEl.textContent = `Updated ${timeText(new Date().toISOString())}`;
  return { ok: true };
}

function stop() { clearInterval(timer); timer = null; }

/**
 * Start the Requests list. Returns { ok } or { ok: false, status, message } (wrong PIN…).
 * opts: { api, pharmacyId, pharmacyName, getPin, onCount }
 */
export async function startRequests(opts) {
  ({ api, pharmacyId, pharmacyName, getPin, onCount = () => {} } = opts);
  pendingList = $('pending-list'); doneList = $('done-list');
  pendingEmpty = $('pending-empty'); doneEmpty = $('done-empty'); liveEl = $('rq-live');
  seen = new Set();
  const first = await refresh();
  if (first.ok) { stop(); timer = setInterval(refresh, POLL_MS); }
  return first;
}
