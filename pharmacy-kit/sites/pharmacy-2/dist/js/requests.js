// The pharmacist's Requests screen: hold requests waiting for a Yes or No.
// Every value from a request is placed with textContent, never as HTML.
// The PIN stays in this page's memory only and goes only to the hold service.

const TZ = 'Africa/Lagos'; // Kano time (UTC+1, no daylight saving)
const POLL_MS = 5000;

const $ = (id) => document.getElementById(id);
const form = $('pin-form');
const pinInput = $('pin-input');
const pinError = $('pin-error');
const wrap = $('rq-list-wrap');
const pendingList = $('pending-list');
const doneList = $('done-list');
const pendingEmpty = $('pending-empty');
const countEl = $('pending-count');
const liveEl = $('rq-live');

let api = '';
let pharmacyId = '';
let pharmacyName = '';
let pin = '';
let timer = null;
let seen = new Set();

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
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), 'X-ML-Pin': pin, ...(init.headers || {}) },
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
      el('span', { id: `${untilId}-hint`, class: 'rq-note', text: '(optional, Kano time)' })),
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
    wrap.hidden = true;
    pinError.textContent = data.message || `Could not open requests (${res.status}).`;
    pinError.hidden = false;
    return false;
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
  countEl.textContent = String(pending.length);
  pendingEmpty.hidden = pending.length > 0;
  document.title = `${pending.length ? `(${pending.length}) ` : ''}Hold requests — ${pharmacyName}`;
  liveEl.textContent = `Updated ${timeText(new Date().toISOString())}`;
  return true;
}

function stop() { clearInterval(timer); timer = null; }

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  pin = pinInput.value.trim();
  pinError.hidden = true;
  seen = new Set();
  if (await refresh()) {
    wrap.hidden = false;
    stop();
    timer = setInterval(refresh, POLL_MS);
  }
});

// Locally, the patient app is http://localhost:8000.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  document.querySelectorAll('[data-site-link="patient"]').forEach((a) => { a.href = 'http://localhost:8000/'; });
}

async function init() {
  const [profile, config, stock] = await Promise.all(['profile.json', 'config.json', 'stock.json'].map((f) => fetch(f, { cache: 'no-store' }).then((r) => r.json())));
  api = config.holds_api;
  pharmacyId = stock.pharmacy_id || profile.id;
  pharmacyName = profile.name;
  // The three MedicineLink demo pharmacies publish a demo PIN for judges. A real
  // pharmacy's profile has no demo_pin, and its PIN is only in the worker's secrets.
  if (profile.demo === true && profile.demo_pin) {
    pinInput.value = profile.demo_pin;
    $('pin-note').hidden = false;
    if (new URLSearchParams(location.search).has('open')) form.requestSubmit();
  }
}
init().catch((err) => {
  pinError.textContent = `Could not load this pharmacy's settings: ${err.message}`;
  pinError.hidden = false;
});
