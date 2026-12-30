import { addTrace, clearTrace, initTrace, openTrace, setLive } from './trace.js';
import { renderResults, renderLoading, renderEmpty, renderError, renderNotice, applySort, renderParsedChips, renderResultsHeading, setRegisterMeta } from './results.js';
import { REGISTER_LIMIT } from '../brand/register-wording.js';
import { initConsent, grantedHosts } from './consent.js';
import { BUSY_MESSAGE } from '../brand/quiet-chat.js';
import { verifyRows, findInjection } from './verify.js';

import { loadPeers, resolvePeer } from './peers.js';
import { initHold, pharmacistTarget } from './hold.js';

const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const btnSearch = document.getElementById('btn-search');
const resultsSection = document.getElementById('results-section');
const resultsBody = document.getElementById('results-body');
const parsedChipsEl = document.getElementById('parsed-chips');
const headingEl = document.getElementById('results-heading');
const sublineEl = document.getElementById('results-subline');
const disclaimerEl = document.getElementById('results-disclaimer');
const teaserEl = document.getElementById('trace-teaser');

let currentRows = [];
let searchStartTime = null;
let busy = false;
const flaggedHosts = new Set(); // pharmacies whose reply carried instruction-like text

// Area reference points: the sample pharmacy in each area (from their sample profiles).
const AREAS = {
  'Sabon Gari, Kano': { lat: 12.0022, lng: 8.5227 },
  'Nasarawa GRA, Kano': { lat: 11.9971, lng: 8.5156 },
  'Kofar Nassarawa, Kano': { lat: 12.0088, lng: 8.5312 },
};
let area = 'Sabon Gari, Kano';

const peersReady = loadPeers().catch((err) => { console.error('links.json', err); return { peers: [], holdsApi: '' }; });

// ── Published files: the facts a row may show ─────────────────────────────────

/** stock.json + profile.json of each pharmacy the visitor allowed this session. */
async function fetchPharmacyFiles(rows) {
  const { peers } = await peersReady;
  const allowed = grantedHosts();
  const files = {};
  await Promise.all([...new Set(rows.map((r) => r.pharmacy_name))].map(async (name) => {
    const peer = peers.find((p) => p.label === name && p.pharmacy);
    if (!peer) {
      addTrace({ type: 'peer-check', origin: name, purpose: 'not a pharmacy in links.json — row shown as not verified' });
      return;
    }
    if (!allowed.has(new URL(peer.origin).host)) return; // never contact a site the visitor did not allow
    try {
      const get = (f) => fetch(new URL(f, peer.base), { cache: 'no-store', credentials: 'omit' }).then((r) => (r.ok ? r.json() : null));
      const [stock, profile] = await Promise.all([get('stock.json'), get('profile.json')]);
      files[name] = { origin: peer.origin, slot: peer.slot, stock, profile };
    } catch (err) {
      addTrace({ type: 'peer-check', origin: peer.origin, purpose: `could not read the published stock file: ${err.message}` });
    }
  }));
  return files;
}

// ── ml-show-results: the coordinator's rows, checked against the files ───────

let pendingRender = Promise.resolve();
document.addEventListener('ml-show-results', (e) => { pendingRender = pendingRender.then(() => showResults(e.detail)).catch((err) => console.error(err)); });

// The fields a model-made row may set. Everything else (price, phone, address, update
// time) comes from the pharmacy's own files in verifyRows.
const ROW_FIELDS = ['medicine_name', 'strength', 'form', 'availability', 'nafdac_number', 'nafdac_status'];

/** Each row named by its pharmacy's links.json label, whatever the model called it. */
async function namedRows(results) {
  const { peers } = await peersReady;
  return results.map((row) => {
    const out = {};
    for (const k of ROW_FIELDS) if (row[k] !== undefined) out[k] = row[k];
    const peer = resolvePeer(peers, row);
    out.pharmacy_name = peer ? peer.label : String(row.pharmacy_name || row.pharmacy || 'Unknown pharmacy');
    if (peer && row.pharmacy !== peer.slot) addTrace({ type: 'peer-check', origin: peer.origin, purpose: `model named the pharmacy "${row.pharmacy || row.pharmacy_name}" — matched to ${peer.label}` });
    return out;
  });
}

async function showResults({ query, results: raw }) {
  const results = await namedRows(raw);
  const files = await fetchPharmacyFiles(results);
  const { rows, flags } = verifyRows(results, files, { from: AREAS[area] });
  for (const f of flags) {
    if (f.kind === 'injection') {
      flaggedHosts.add(new URL(f.origin).host);
      addTrace({ type: 'injection-flag', origin: f.origin, purpose: `${f.where}: "${f.excerpt}" — treated as data, not followed` });
    } else {
      addTrace({ type: 'peer-mismatch', origin: f.origin, purpose: `model said ${f.kind === 'price-mismatch' ? '₦' : ''}${f.said}, the pharmacy's file says ${f.file} — file used` });
    }
  }
  for (const r of rows) {
    if (r.origin && flaggedHosts.has(new URL(r.origin).host)) r.flagged = true;
    addTrace({ type: 'peer-check', origin: r.origin || r.pharmacy_name, purpose: r.verified ? `checked against ${r.pharmacy_name}'s published stock file` : 'not checked (no permission or no file) — shown as reported' });
  }
  currentRows = applySort(rows);
  const found = currentRows.filter((r) => r.availability === 'plenty' || r.availability === 'few').length;
  renderParsedChips({ medicine_name: query }, parsedChipsEl);
  renderResults(currentRows, resultsBody);
  renderResultsHeading(found, currentRows.length, headingEl, sublineEl);
  resultsSection.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (disclaimerEl) {
    disclaimerEl.textContent = `Sample data. ${REGISTER_LIMIT} MedicineLink gives no medical advice: ask a pharmacist or doctor about doses or alternatives.`;
    disclaimerEl.classList.remove('hidden');
  }
}

// ── The runtime's own trace → the AGENT-mode drawer ──────────────────────────

let peerHosts = new Map(); // host → slot
peersReady.then(({ peers }) => { peerHosts = new Map(peers.map((p) => [new URL(p.origin).host, p])); });

function watchRuntimeTrace(trace) {
  trace.addEventListener('event', (e) => {
    const ev = e.detail || {};
    const peer = peerHosts.get(ev.peerOrigin) || peerHosts.get(ev.origin);
    if (ev.kind === 'remote_call' && ev.phase === 'start') {
      addTrace({ type: 'call-start', origin: ev.peerOrigin, agent: peer?.slot || ev.network });
    } else if (ev.kind === 'remote_call' && ev.phase === 'end') {
      addTrace({ type: ev.status === 'error' ? 'call-error' : 'call-end', origin: ev.peerOrigin, agent: peer?.slot || ev.network, duration: Math.round(ev.durationMs || 0), ...(ev.error ? { error: ev.error } : {}) });
    } else if (ev.kind === 'tool' && ev.phase === 'end') {
      if (/^website_/.test(ev.tool || '')) addTrace({ type: ev.status === 'error' ? 'tool-error' : 'tool', origin: ev.origin, agent: ev.tool, duration: Math.round(ev.durationMs || 0) });
      const hit = findInjection(ev.resultPreview);
      if (hit) {
        flaggedHosts.add(ev.origin);
        addTrace({ type: 'injection-flag', origin: peerHosts.get(ev.origin) ? ev.origin : (ev.tool || ev.origin), purpose: `${ev.tool} reply: "${hit}" — treated as data, not followed` });
      }
    } else if (ev.kind === 'composition_limit') {
      addTrace({ type: 'limit', origin: ev.origin, purpose: ev.reason });
    }
  });
}

// ── Trace teaser bar ──────────────────────────────────────────────────────────

function updateTraceTeaser() {
  if (!teaserEl || !currentRows.length) { teaserEl?.classList.add('hidden'); return; }
  const answered = currentRows.filter((r) => r.verified).length;
  const elapsed = searchStartTime ? ((Date.now() - searchStartTime) / 1000).toFixed(1) : null;
  teaserEl.classList.remove('hidden');
  teaserEl.innerHTML = `
    <div class="trace-teaser-inner">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--ml-dark-ok)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
        <path d="M12 7v5M12 12l-5.5 5.5M12 12l5.5 5.5"/>
      </svg>
      <div class="trace-teaser-text">
        <span class="trace-teaser-main">${answered} pharmacy ${answered !== 1 ? 'sites' : 'site'} answered${elapsed ? ` in ${elapsed} s` : ''}</span>
        <span class="trace-teaser-sub">Each one ran its own agents, after you said yes</span>
      </div>
      <button type="button" class="trace-teaser-link" id="btn-open-trace">How we got this</button>
    </div>`;
  document.getElementById('btn-open-trace')?.addEventListener('click', () => openTrace());
}

document.addEventListener('click', (e) => { if (e.target.closest('.btn-trace-link')) openTrace(); });

// ── Main search ───────────────────────────────────────────────────────────────

async function handleSearch(event) {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query || busy) return;
  busy = true;
  btnSearch.disabled = true;
  btnSearch.textContent = 'Searching…';
  searchStartTime = Date.now();
  currentRows = [];
  clearTrace();
  setLive(true);
  resultsSection.classList.remove('hidden');
  renderLoading(resultsBody);
  parsedChipsEl.innerHTML = '';
  teaserEl?.classList.add('hidden');
  disclaimerEl?.classList.add('hidden');
  if (headingEl) headingEl.textContent = 'Asking pharmacies…';
  addTrace({ type: 'search-start', query });

  try {
    const engine = window.__nsweb?.engine;
    if (!engine) {
      renderNotice(resultsBody, 'MedicineLink is still loading — please try again in a moment.');
      if (headingEl) headingEl.textContent = '';
      return;
    }
    const result = await engine.runTurn(query);
    addTrace({ type: 'search-end', answerLength: result?.text?.length ?? 0 });
    await new Promise((r) => setTimeout(r, 0));
    await pendingRender; // rows are checked against the pharmacies' files before they show
    const text = String(result?.text || '');
    if (!currentRows.length && text.includes(BUSY_MESSAGE)) {
      renderNotice(resultsBody, BUSY_MESSAGE);
      if (headingEl) headingEl.textContent = '';
    } else if (!currentRows.length && /pharmacist or doctor/i.test(text)) {
      // A question MedicineLink must not answer (doses, alternatives): say so plainly.
      renderNotice(resultsBody, 'MedicineLink can only show what pharmacies stock. It cannot advise on doses or alternatives — please ask a pharmacist or doctor.');
      if (headingEl) headingEl.textContent = '';
    } else if (!currentRows.length) {
      renderEmpty(resultsBody);
      if (headingEl) headingEl.textContent = 'No results';
    }
  } catch (err) {
    addTrace({ type: 'search-error', error: err.message });
    if (currentRows.length) renderResults(currentRows, resultsBody, { partialError: true });
    else renderError(resultsBody);
    if (headingEl && !currentRows.length) headingEl.textContent = '';
  } finally {
    busy = false;
    btnSearch.disabled = false;
    btnSearch.textContent = 'Search';
    setLive(false);
    if (currentRows.length) updateTraceTeaser();
  }
}

// ── Example search ────────────────────────────────────────────────────────────

document.querySelectorAll('.btn-example').forEach((btn) => {
  btn.addEventListener('click', () => { searchInput.value = btn.textContent.trim(); searchInput.focus(); });
});

// ── Area picker ───────────────────────────────────────────────────────────────

function initAreaPicker() {
  const overlay = document.getElementById('area-overlay');
  const locationBtn = document.getElementById('btn-location');
  const locationLabel = document.getElementById('location-label');
  if (!overlay) return;
  locationBtn?.addEventListener('click', () => overlay.classList.remove('hidden'));
  document.getElementById('btn-close-area')?.addEventListener('click', () => overlay.classList.add('hidden'));
  overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.add('hidden'); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.classList.contains('hidden')) overlay.classList.add('hidden'); });
  overlay.querySelectorAll('.area-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      area = btn.dataset.area;
      if (locationLabel) locationLabel.textContent = area;
      locationBtn?.setAttribute('aria-label', `Change area: ${area}`);
      overlay.classList.add('hidden');
    });
  });
}

// ── View as: Patient | Pharmacist ─────────────────────────────────────────────

async function initViewAs() {
  const overlay = document.getElementById('pharmacist-overlay');
  const list = document.getElementById('pharmacist-list');
  const close = () => overlay.classList.add('hidden');
  document.getElementById('btn-close-pharmacist').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.getElementById('viewas-pharmacist').addEventListener('click', async () => {
    const { peers } = await peersReady;
    const first = pharmacistTarget();
    const pharmacies = peers.filter((p) => p.pharmacy).sort((a, b) => (b.slot === first?.slot) - (a.slot === first?.slot));
    list.replaceChildren(...pharmacies.map((p) => {
      const a = document.createElement('a');
      a.className = 'area-item';
      a.href = new URL('requests.html?open', p.base).href;
      a.target = 'ml-pharmacist';
      a.rel = 'noopener';
      a.textContent = `${p.label} — Requests screen${p.slot === first?.slot ? ' (your request)' : ''}`;
      a.addEventListener('click', close);
      return a;
    }));
    overlay.classList.remove('hidden');
    list.querySelector('a')?.focus();
  });
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────

initTrace();
fetch('data/register-meta.json').then((r) => (r.ok ? r.json() : null)).then(setRegisterMeta).catch(() => {});
initConsent();
initAreaPicker();
initViewAs();
peersReady.then(({ peers, holdsApi }) => initHold({ getRows: () => currentRows, peers, holdsApi }));
searchForm.addEventListener('submit', handleSearch);

// The runtime boots in site.js; watch its trace once it is up.
(function waitForRuntime(tries = 0) {
  if (window.__nsweb?.trace) { watchRuntimeTrace(window.__nsweb.trace); return; }
  if (tries < 200) setTimeout(() => waitForRuntime(tries + 1), 100);
}());
