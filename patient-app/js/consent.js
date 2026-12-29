import { addTrace } from './trace.js';

// session-level consent map: origin → 'session' | 'once' | 'denied'
const sessionConsent = new Map();
// hosts the visitor allowed at least once this page visit (session or once). The page
// reads only these pharmacies' public stock files to check their agents' replies.
const granted = new Set();
export function grantedHosts() { return new Set(granted); }

let overlayEl, originEl, purposeEl, titleEl;
let resolveConsent = null;

export function initConsent() {
  overlayEl = document.getElementById('consent-overlay');
  originEl = document.getElementById('consent-origin');
  purposeEl = document.getElementById('consent-purpose');
  titleEl = document.getElementById('consent-title');

  document.getElementById('btn-allow-session').addEventListener('click', () => resolve('session'));
  document.getElementById('btn-allow-once').addEventListener('click', () => resolve('once'));
  document.getElementById('btn-deny').addEventListener('click', () => resolve('denied'));
}

function resolve(decision) {
  overlayEl.classList.add('hidden');
  if (resolveConsent) {
    resolveConsent(decision);
    resolveConsent = null;
  }
}

/**
 * Request consent for an origin before making a cross-origin agent call.
 * Returns true if granted, false if denied.
 * Session-level grants skip the prompt on subsequent calls.
 */
export async function requestConsent(origin, label, requestText = '') {
  const purpose = label || origin;
  if (sessionConsent.get(origin) === 'session') {
    granted.add(origin);
    addTrace({ type: 'consent-granted', origin, scope: 'session (remembered)' });
    return true;
  }
  if (sessionConsent.get(origin) === 'denied') {
    addTrace({ type: 'consent-denied', origin });
    return false;
  }

  addTrace({ type: 'consent-prompt', origin, purpose });

  // Destination and nature of the request, before any contact (spec §3.2, §5).
  titleEl.textContent = `Ask ${purpose}?`;
  originEl.textContent = origin;
  purposeEl.textContent = requestText
    ? `MedicineLink will run this pharmacy's own agents in your browser and send them: “${String(requestText).slice(0, 140)}”. They never get your key or this chat.`
    : `MedicineLink will run ${purpose}'s own agents in your browser.`;
  overlayEl.classList.remove('hidden');

  // trap focus inside the modal
  const firstBtn = overlayEl.querySelector('.btn');
  if (firstBtn) firstBtn.focus();

  const decision = await new Promise(res => { resolveConsent = res; });

  if (decision === 'session' || decision === 'once') granted.add(origin);
  if (decision === 'session') {
    sessionConsent.set(origin, 'session');
    addTrace({ type: 'consent-granted', origin, scope: 'session' });
    return true;
  }
  if (decision === 'once') {
    addTrace({ type: 'consent-granted', origin, scope: 'once' });
    return true;
  }

  sessionConsent.set(origin, 'denied');
  addTrace({ type: 'consent-denied', origin });
  return false;
}

export function hasConsent(origin) {
  return sessionConsent.get(origin) === 'session';
}

export function clearConsent() {
  sessionConsent.clear();
}
