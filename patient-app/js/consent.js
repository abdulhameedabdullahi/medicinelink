import { addTrace } from './trace.js';
import { loadPeers, currentChoice } from './peers.js';

// Consent is asked per pharmacy (name and web address), not per host: five pharmacies
// share one hosting site. Keys: a pharmacy's base URL, or the checker's origin.
//   remembered: key → 'session' | 'denied'   (this page visit)
//   searchAll:  the place id the visitor allowed in full "for this search"
const remembered = new Map();
const granted = new Set(); // keys the visitor allowed at least once this visit
let searchAll = null;

/** The keys (pharmacy base URLs, checker origin) the visitor allowed this visit. */
export function grantedKeys() { return new Set(granted); }

/** Call at the start of each search: "allow all … for this search" lasts one search. */
export function startSearchConsent() { searchAll = null; }

let overlayEl, originEl, purposeEl, titleEl, avatarEl, allBtn;
let resolveConsent = null;
let lastFocus = null;

export function initConsent() {
  overlayEl = document.getElementById('consent-overlay');
  originEl = document.getElementById('consent-origin');
  purposeEl = document.getElementById('consent-purpose');
  titleEl = document.getElementById('consent-title');
  avatarEl = document.getElementById('consent-avatar');
  allBtn = document.getElementById('btn-allow-all');
  document.getElementById('btn-allow-session').addEventListener('click', () => resolve('session'));
  document.getElementById('btn-allow-once').addEventListener('click', () => resolve('once'));
  document.getElementById('btn-deny').addEventListener('click', () => resolve('denied'));
  allBtn?.addEventListener('click', () => resolve('all'));
  overlayEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); resolve('denied'); }
    if (e.key !== 'Tab') return;
    const items = [...overlayEl.querySelectorAll('button:not([hidden])')];
    const i = items.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); items[items.length - 1].focus(); }
    else if (!e.shiftKey && i === items.length - 1) { e.preventDefault(); items[0].focus(); }
  });
}

function resolve(decision) {
  overlayEl.classList.add('hidden');
  lastFocus?.focus?.();
  if (resolveConsent) { resolveConsent(decision); resolveConsent = null; }
}

const initials = (name) => String(name).replace(/\(demo\)/i, '').split(/\s+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'PH';

/**
 * Ask before a call to a partner. info is the runtime's consent info: peerLabel is the
 * slot (pharmacy_1…, nafdac_checker), peerOrigin its host. Returns true if allowed.
 */
export async function requestConsent(info) {
  const { peers } = await loadPeers();
  const peer = peers.find((p) => p.slot === info.peerLabel) || null;
  // Agent Customs' own assistant, called by our site_safety agent (the guide's partner
  // path): the same plain card as the direct check, naming the site and what is sent.
  if (!peer && partner && info.peerOrigin && sameOrigin(info.peerOrigin, partner.origin)) {
    const sent = info.requestText ? String(info.requestText).slice(0, 140) : 'a pharmacy website address';
    return askPartnerConsent({
      key: `agent:${partner.origin}:${sent}`,
      title: `Ask ${partner.name} (another team's site) to check this pharmacy's website for safety problems?`,
      where: `${partner.host} — another team's site`,
      avatar: 'AC',
      purpose: `We'll send only the website address, in this request: "${sent}". Its assistant runs in your browser on MedicineLink's AI. It never gets this chat, your name, your phone number or where you are.`,
    });
  }
  // Another team's safety check found problems with this pharmacy's site: the visitor
  // decides, on a card that says so. "Allow all" and "this visit" do not cover it.
  let warning = null;
  if (peer?.pharmacy && trustGate) {
    const t = await trustGate(peer);
    if (t?.status === 'hold' || t?.status === 'denied') warning = t;
  }
  const key = peer ? (peer.pharmacy ? peer.base : peer.origin) : info.peerOrigin;
  const name = peer?.label || info.peerLabel || info.peerOrigin;
  const where = peer?.pharmacy ? peer.base : (peer?.origin || info.peerOrigin);
  const place = currentChoice().place;

  if (warning) return askWarned(peer, warning);
  if (peer?.pharmacy && searchAll && searchAll === peer.place) {
    granted.add(key);
    addTrace({ type: 'consent-granted', origin: name, scope: `all pharmacies in ${peer.placeName}, this search` });
    return true;
  }
  if (remembered.get(key) === 'session') {
    granted.add(key);
    addTrace({ type: 'consent-granted', origin: name, scope: 'this visit (remembered)' });
    return true;
  }
  if (remembered.get(key) === 'denied') {
    addTrace({ type: 'consent-denied', origin: name });
    return false;
  }

  addTrace({ type: 'consent-prompt', origin: name, purpose: where });
  // Who, where, and what is sent, before any contact (spec §3.2, §5).
  titleEl.textContent = `Ask ${name}?`;
  originEl.textContent = where;
  if (avatarEl) avatarEl.textContent = peer?.pharmacy ? initials(name) : 'NC';
  const sent = info.requestText ? `“${String(info.requestText).slice(0, 140)}”` : 'your search';
  purposeEl.textContent = peer?.pharmacy
    ? `MedicineLink will run this pharmacy's own assistant in your browser and send it ${sent}. It never gets this chat or any key.`
    : `MedicineLink will ask the NAFDAC Checker to look up registration numbers: ${sent}.`;
  if (allBtn) {
    allBtn.hidden = !peer?.pharmacy;
    allBtn.textContent = `Allow all pharmacies in ${peer?.placeName || place?.name || 'this place'} for this search`;
  }
  lastFocus = document.activeElement;
  overlayEl.classList.remove('hidden');
  overlayEl.querySelector('.btn')?.focus();

  const decision = await new Promise((res) => { resolveConsent = res; });
  if (decision === 'denied') {
    remembered.set(key, 'denied');
    addTrace({ type: 'consent-denied', origin: name });
    return false;
  }
  granted.add(key);
  if (decision === 'all') {
    searchAll = peer.place;
    addTrace({ type: 'consent-granted', origin: name, scope: `all pharmacies in ${peer.placeName}, this search` });
  } else if (decision === 'session') {
    remembered.set(key, 'session');
    addTrace({ type: 'consent-granted', origin: name, scope: 'this visit' });
  } else {
    addTrace({ type: 'consent-granted', origin: name, scope: 'once' });
  }
  return true;
}

let trustGate = null;
let partner = null;
// The runtime names a peer by its host ("montbaga.github.io"), config by its origin.
const hostOf = (v) => { try { return new URL(/^https?:\/\//.test(v) ? v : `https://${v}`).host; } catch { return ''; } };
const sameOrigin = (a, b) => !!hostOf(a) && hostOf(a) === hostOf(b);
/** { name, origin, host } of the trust-check partner, for the runtime's card on the agent path. */
export function setPartner(info) { partner = info; }

let warningText = (t) => t.summary || 'a safety check found problems';
/** fn(result) → the problems in simple words (trust-check.js plainWords). */
export function setWarningText(fn) { warningText = fn; }

/** A pharmacy another team's check flagged: asked on a warning card, once, never remembered. */
async function askWarned(peer, result) {
  addTrace({ type: 'consent-prompt', origin: peer.label, purpose: `${peer.base} — with a safety warning` });
  titleEl.textContent = `Ask ${peer.label} anyway?`;
  originEl.textContent = peer.base;
  if (avatarEl) avatarEl.textContent = initials(peer.label);
  purposeEl.textContent = `Warning: a safety check by Agent Customs (another team's site) found problems with this pharmacy's website. ${warningText(result)}. MedicineLink will only ask it if you say so.`;
  if (allBtn) allBtn.hidden = true;
  const sessionBtn = document.getElementById('btn-allow-session');
  if (sessionBtn) sessionBtn.hidden = true;
  lastFocus = document.activeElement;
  overlayEl.classList.remove('hidden');
  overlayEl.querySelector('.btn:not([hidden])')?.focus();
  const decision = await new Promise((res) => { resolveConsent = res; });
  if (sessionBtn) sessionBtn.hidden = false;
  if (decision === 'denied') { addTrace({ type: 'consent-denied', origin: peer.label, purpose: 'not asked: you said no after the safety warning' }); return false; }
  granted.add(peer.base);
  addTrace({ type: 'consent-granted', origin: peer.label, scope: 'once, after the safety warning' });
  return true;
}

/** The same warning before a hold at a flagged pharmacy. Resolves true to go ahead. */
export async function askHoldWarning(label, result) {
  titleEl.textContent = `Ask ${label} to hold it anyway?`;
  originEl.textContent = 'Safety warning';
  if (avatarEl) avatarEl.textContent = initials(label);
  purposeEl.textContent = `A safety check by Agent Customs (another team's site) found problems with this pharmacy's website. ${warningText(result)}. Go ahead only if you trust this pharmacy.`;
  if (allBtn) allBtn.hidden = true;
  const sessionBtn = document.getElementById('btn-allow-session');
  if (sessionBtn) sessionBtn.hidden = true;
  lastFocus = document.activeElement;
  overlayEl.classList.remove('hidden');
  overlayEl.querySelector('.btn:not([hidden])')?.focus();
  const decision = await new Promise((res) => { resolveConsent = res; });
  if (sessionBtn) sessionBtn.hidden = false;
  addTrace({ type: decision === 'denied' ? 'consent-denied' : 'consent-granted', origin: label, ...(decision === 'denied' ? { purpose: 'no hold: you said no after the safety warning' } : { scope: 'hold, after the safety warning' }) });
  return decision !== 'denied';
}
/** fn(peer) → the trust check's result for that pharmacy (trust-check.js), awaited before its card. */
export function setTrustGate(fn) { trustGate = fn; }

/**
 * The same card for a partner that is not a pharmacy (the trust check): who, where, and
 * exactly what is sent. Remembered for this visit when the visitor allows it for the visit.
 */
export async function askPartnerConsent({ key, title, where, purpose, avatar }) {
  if (remembered.get(key) === 'session') { addTrace({ type: 'consent-granted', origin: where, scope: 'this visit (remembered)' }); return true; }
  if (remembered.get(key) === 'denied') { addTrace({ type: 'consent-denied', origin: where }); return false; }
  addTrace({ type: 'consent-prompt', origin: where, purpose: title });
  titleEl.textContent = title;
  originEl.textContent = where;
  if (avatarEl) avatarEl.textContent = avatar || 'P';
  purposeEl.textContent = purpose;
  if (allBtn) allBtn.hidden = true;
  lastFocus = document.activeElement;
  overlayEl.classList.remove('hidden');
  overlayEl.querySelector('.btn')?.focus();
  const decision = await new Promise((res) => { resolveConsent = res; });
  if (decision === 'denied') { remembered.set(key, 'denied'); addTrace({ type: 'consent-denied', origin: where }); return false; }
  if (decision === 'session') remembered.set(key, 'session');
  addTrace({ type: 'consent-granted', origin: where, scope: decision === 'session' ? 'this visit' : 'once' });
  return true;
}

export function clearConsent() { remembered.clear(); searchAll = null; }
