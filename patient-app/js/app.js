import { addTrace, clearTrace, initTrace, openTrace, setLive, agentModeOn } from './trace.js';
import { renderResults, renderLoading, renderEmpty, renderError, renderNotice, applySort, renderParsedChips, renderResultsHeading, setRegisterMeta, setSearchContext, escapeHtml } from './results.js';
import { REGISTER_LIMIT } from '../brand/register-wording.js';
import { initConsent, grantedKeys, startSearchConsent, setTrustGate, askPartnerConsent, setPartner, setWarningText, askHoldWarning } from './consent.js';
import { createTrustCheck, plainWords, isFlagged } from './trust-check.js';
import { BUSY_MESSAGE } from '../brand/quiet-chat.js';
import { verifyRows, findInjection } from './verify.js';

import { loadPeers, resolvePeer, currentChoice, setChoice, onPlaceChange, bindForSearch } from './peers.js';
import { originPoint } from './places.js';
import { initHold, pharmacistTarget, listHolds, refreshHold, kanoTime, progressHtml } from './hold.js';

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

const peersReady = loadPeers().catch((err) => { console.error('links.json', err); return { peers: [], holdsApi: '' }; });

// Site safety check by another team (Agent Customs). See trust-check.js: an extra signal,
// never a bypass. Automatic for pharmacy sites that are not our declared partners, and for
// all once the AGENT trace is open; otherwise only when the visitor taps the card's button.
let trustConfig = null;
let trustNow = null; // the checker once loaded, for decisions that cannot wait (a click)
const trustReady = peersReady.then(async ({ trustCheck }) => {
  if (!trustCheck) return null;
  trustConfig = trustCheck;
  const { ActionBridgeClient } = await import('../runtime/action-transport.js');
  const trust = createTrustCheck({ config: trustCheck, askConsent: askPartnerConsent, Client: ActionBridgeClient, trace: addTrace, agentMode: agentModeOn });
  setTrustGate((peer) => trust.verdictFor(peer));
  setPartner({ name: trustCheck.name, origin: trustCheck.origin, host: new URL(trustCheck.site).host });
  setWarningText((r) => plainWords(r).replace(/^Problems found: /, 'Problems: '));
  trust.onResult(() => fillSafetyRows());
  trustNow = trust;
  return trust;
}).catch((err) => { console.error('trust check', err); return null; });

/** Each card's "Site safety check" row, from what is known now (no call). */
async function fillSafetyRows() {
  const trust = await trustReady;
  for (const row of document.querySelectorAll('.card-safety[data-safety-url]')) {
    if (!trust) { row.hidden = true; continue; }
    const result = trust.known(row.dataset.safetyUrl);
    if (row.dataset.busy !== '1') row.querySelector('.card-safety-result').textContent = plainWords(result);
    row.classList.toggle('card-safety--warn', isFlagged(result));
    row.classList.toggle('card-safety--ok', result?.status === 'cleared');
    row.querySelector('.card-safety-btn').hidden = !!result && ['cleared', 'hold', 'denied'].includes(result.status);
    row.querySelector('.card-safety-agent').hidden = !agentModeOn();
  }
}
document.addEventListener('ml-agent-mode', () => fillSafetyRows());

const peerForUrl = async (url) => (await peersReady).peers.find((p) => p.pharmacy && p.url === url) || null;

document.addEventListener('click', async (e) => {
  // "Check this pharmacy's site": the direct, model-free check (about 5 s).
  const btn = e.target.closest('.card-safety-btn');
  if (btn) {
    const row = btn.closest('.card-safety');
    const peer = await peerForUrl(row.dataset.safetyUrl);
    const trust = await trustReady;
    if (!peer || !trust) return;
    btn.disabled = true; row.dataset.busy = '1';
    row.querySelector('.card-safety-result').textContent = 'Checking…';
    try { await trust.checkOne(peer); } finally { btn.disabled = false; row.dataset.busy = '0'; fillSafetyRows(); }
    return;
  }
  // AGENT mode: ask Agent Customs' own assistant, through our site_safety agent (the guide's
  // partner path). It runs on MedicineLink's AI, so it is offered only here, one at a time.
  const agentBtn = e.target.closest('.card-safety-agent');
  if (agentBtn) {
    const row = agentBtn.closest('.card-safety');
    const out = row.querySelector('.card-safety-agent-reply');
    const peer = await peerForUrl(row.dataset.safetyUrl);
    const engine = window.__nsweb?.engine;
    if (!peer || !engine || document.querySelector('#btn-search')?.disabled) return;
    agentBtn.disabled = true; out.hidden = false; out.textContent = 'Asking Agent Customs\' assistant…';
    try {
      bindForSearch(engine);
      const result = await Promise.race([
        engine.runTurn(`SITE CHECK for ${peer.label} (${peer.slot}): ${peer.url}`),
        new Promise((r) => setTimeout(() => r(null), 60_000)),
      ]);
      const text = String(result?.text || '').replace(/[*_`#>|]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300);
      const hit = findInjection(text);
      if (hit) addTrace({ type: 'injection-flag', origin: trustConfig?.name || 'Agent Customs', purpose: `reply had instructions — ignored: "${hit}"` });
      out.textContent = !text || hit ? 'Check unavailable right now' : `Agent Customs' assistant says (through MedicineLink's AI): ${text}`;
    } catch { out.textContent = 'Check unavailable right now'; } finally { agentBtn.disabled = false; }
    return;
  }
}, true);

// A hold at a pharmacy whose site was flagged needs the visitor's go-ahead first.
const holdGoAhead = new Set();
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-hold');
  if (!btn || btn.disabled) return;
  const url = btn.closest('.result-card')?.querySelector('.card-safety')?.dataset.safetyUrl;
  const trust = trustNow;
  if (!url || !trust || holdGoAhead.has(url) || !trust.isFlagged(url)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const name = (btn.closest('.result-card').querySelector('.card-name')?.firstChild?.textContent || 'this pharmacy').trim();
  if (await askHoldWarning(name, trust.known(url))) { holdGoAhead.add(url); btn.click(); }
}, true);

// ── Published files: the facts a row may show ─────────────────────────────────

/**
 * The stock and profile of each pharmacy the visitor allowed this visit: the stock the
 * pharmacist last published (hold service), else the site's own stock.json.
 */
async function fetchPharmacyFiles(rows) {
  const { peers, holdsApi } = await peersReady;
  const allowed = grantedKeys();
  const files = {};
  await Promise.all([...new Set(rows.map((r) => r.pharmacy_name))].map(async (name) => {
    const peer = peers.find((p) => p.label === name && p.pharmacy);
    if (!peer) {
      addTrace({ type: 'peer-check', origin: name, purpose: 'not one of the pharmacies asked: row shown as not checked' });
      return;
    }
    if (!allowed.has(peer.base)) return; // never contact a pharmacy the visitor did not allow
    try {
      const get = (f) => fetch(new URL(f, peer.base), { cache: 'no-store', credentials: 'omit' }).then((r) => (r.ok ? r.json() : null));
      const published = async (what) => {
        if (!holdsApi || !peer.id) return null;
        try {
          const r = await fetch(`${holdsApi}/pharmacies/${encodeURIComponent(peer.id)}/${what}`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout?.(2500) });
          const d = r.ok ? await r.json() : null;
          return d?.ok ? d[what] : null;
        } catch { return null; }
      };
      const [pubStock, pubListing, siteStock, profile] = await Promise.all([published('stock'), published('listing'), get('stock.json'), get('profile.json')]);
      const stock = pubStock && Array.isArray(pubStock.items) ? pubStock : siteStock;
      files[name] = { origin: peer.origin, base: peer.base, slot: peer.slot, stock, profile: profile ? { ...profile, ...(pubListing || {}) } : profile };
    } catch (err) {
      addTrace({ type: 'peer-check', origin: peer.base, purpose: `could not read the published stock: ${err.message}` });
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
  const { place, area } = currentChoice();
  const { rows, flags } = verifyRows(results, files, { from: originPoint(place, area) });
  // A row for another strength is not an answer to this search: "Not listed", with a note.
  const asked = String(query).match(/(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|%)/i);
  if (asked) {
    const want = `${asked[1]}${asked[2]}`.toLowerCase();
    for (const r of rows) {
      const has = String(r.strength || '').toLowerCase().replace(/\s+/g, '');
      if (has && has !== want && !has.startsWith(`${want}/`)) {
        r.other_strength = r.strength;
        r.availability = 'unknown';
        delete r.price_ngn; delete r.price_range;
      }
    }
  }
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
    addTrace({ type: 'peer-check', origin: r.origin || r.pharmacy_name, purpose: r.verified ? `checked against the published stock file of ${r.pharmacy_name}` : 'not checked (no permission or no file) — shown as reported' });
  }
  currentRows = applySort(rows);
  const found = currentRows.filter((r) => r.availability === 'plenty' || r.availability === 'few').length;
  renderParsedChips({ medicine_name: query }, parsedChipsEl);
  renderResults(currentRows, resultsBody);
  fillSafetyRows();
  renderResultsHeading(found, currentRows.length, headingEl, sublineEl);
  resultsSection.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  if (disclaimerEl) {
    disclaimerEl.textContent = `Sample data. ${REGISTER_LIMIT} MedicineLink gives no medical advice: ask a pharmacist or doctor about doses or alternatives.`;
    disclaimerEl.classList.remove('hidden');
  }
}

// ── The runtime's own trace → the AGENT-mode drawer ──────────────────────────

let peerHosts = new Map(); // host → peer (only where one peer has that host)
let currentPeerList = [];
const spanPeers = new Map(); // trace span id → peer
peersReady.then(({ peers }) => { currentPeerList = peers; peerHosts = new Map(peers.map((p) => [new URL(p.origin).host, p])); });

function watchRuntimeTrace(trace) {
  trace.addEventListener('event', (e) => {
    const ev = e.detail || {};
    // Five pharmacies share a host: match by the URLs the call fetched (or its span), not the host.
    // fetchedUrls is { manifest, hocon, toolBundle } from the runtime (an object, not an array).
    const fetched = ev.fetchedUrls && typeof ev.fetchedUrls === 'object' ? Object.values(ev.fetchedUrls) : [];
    const urls = [...fetched, ev.url].filter(Boolean).map(String);
    let peer = urls.length ? currentPeerList.find((p) => urls.some((u) => u.startsWith(p.base))) : null;
    if (peer && ev.id) spanPeers.set(ev.id, peer);
    if (!peer && ev.id && spanPeers.has(ev.id)) peer = spanPeers.get(ev.id);
    if (!peer && ev.span && spanPeers.has(ev.span)) peer = spanPeers.get(ev.span);
    if (!peer) { const same = currentPeerList.filter((p) => new URL(p.origin).host === ev.peerOrigin); if (same.length === 1) peer = same[0]; }
    if (ev.kind === 'remote_call' && ev.phase === 'start') {
      addTrace({ type: 'call-start', origin: peer?.label || ev.peerOrigin, agent: peer?.slot || ev.network });
    } else if (ev.kind === 'remote_call' && ev.phase === 'end') {
      addTrace({ type: ev.status === 'error' ? 'call-error' : 'call-end', origin: peer?.label || ev.peerOrigin, agent: peer?.slot || ev.network, duration: Math.round(ev.durationMs || 0), ...(ev.error ? { error: ev.error } : {}) });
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
  const { peers } = await peersReady;
  const { place } = currentChoice();
  const asked = peers.filter((p) => p.pharmacy).length;
  setSearchContext({ count: asked, placeName: place?.name || '' });
  if (headingEl) headingEl.textContent = `Asking ${asked} pharmacies in ${place?.name || 'your place'}…`;
  startSearchConsent();
  addTrace({ type: 'search-start', query });
  // Sites that are not our declared partners (and all, in AGENT mode) are checked first.
  await (await trustReady)?.start(peers.filter((p) => p.pharmacy));

  try {
    const engine = window.__nsweb?.engine;
    if (!engine) {
      renderNotice(resultsBody, 'MedicineLink is still loading — please try again in a moment.');
      if (headingEl) headingEl.textContent = '';
      return;
    }
    bindForSearch(engine); // pharmacy_1..5 → this place's pharmacies, nearest first
    const result = await engine.runTurn(query);
    addTrace({ type: 'search-end', answerLength: result?.text?.length ?? 0 });
    await new Promise((r) => setTimeout(r, 0));
    await pendingRender; // rows are checked against the pharmacies' files before they show
    const text = String(result?.text || '');
    if (!currentRows.length && text.includes(BUSY_MESSAGE)) {
      renderNotice(resultsBody, BUSY_MESSAGE);
      if (headingEl) headingEl.textContent = '';
      if (sublineEl) sublineEl.textContent = '';
    } else if (!currentRows.length && /pharmacist or doctor/i.test(text)) {
      // A question MedicineLink must not answer (doses, alternatives): say so plainly.
      renderNotice(resultsBody, 'MedicineLink can only show what pharmacies stock. It cannot advise on doses or alternatives — please ask a pharmacist or doctor.');
      if (headingEl) headingEl.textContent = 'Ask a pharmacist or doctor';
      if (sublineEl) sublineEl.textContent = ''; // no pharmacy was asked about this
    } else if (!currentRows.length) {
      renderEmpty(resultsBody);
      if (headingEl) headingEl.textContent = 'No pharmacy has it today';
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
  // One tap runs the search.
  btn.addEventListener('click', () => { searchInput.value = btn.textContent.trim(); searchForm.requestSubmit(); });
});

// ── Place and area ────────────────────────────────────────────────────────────

const areaOverlay = document.getElementById('area-overlay');
let areaReturnFocus = null;

function placeLabel() {
  const { place, area } = currentChoice();
  return place ? `${area ? `${area}, ` : ''}${place.name}` : 'Choose your place';
}

function renderPlaceUi() {
  const { place, area } = currentChoice();
  const label = placeLabel();
  const chip = document.getElementById('location-label');
  if (chip) chip.textContent = label;
  document.getElementById('btn-location')?.setAttribute('aria-label', `Your place: ${label}. Change`);
  // Home: the place buttons and the area list
  document.querySelectorAll('[data-place]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.place === place?.id)));
  const sel = document.getElementById('area-select');
  if (sel && place) {
    sel.replaceChildren(new Option(`Anywhere in ${place.name}`, ''), ...place.areas.map((a) => new Option(a.name, a.name)));
    sel.value = area || '';
  }
  const overline = document.getElementById('home-overline');
  if (overline && place) overline.textContent = `${place.name} · ${place.pharmacies.length} sample pharmacies`;
  // The overlay: places, then the chosen place's areas
  const list = document.getElementById('area-list');
  if (list && place) {
    list.replaceChildren(
      ...currentPlaces().map((p) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'area-item area-item--place'; b.dataset.pickPlace = p.id;
        b.setAttribute('aria-pressed', String(p.id === place.id));
        b.textContent = p.name;
        return b;
      }),
      Object.assign(document.createElement('p'), { className: 'area-sub', textContent: `Area in ${place.name} (optional)` }),
      ...[{ name: '' }, ...place.areas].map((a) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'area-item'; b.dataset.pickArea = a.name;
        b.setAttribute('aria-pressed', String((area || '') === a.name));
        b.textContent = a.name || `Anywhere in ${place.name}`;
        return b;
      }),
    );
  }
}

let placesList = [];
const currentPlaces = () => placesList;

function openAreaPicker() {
  areaReturnFocus = document.activeElement;
  areaOverlay.classList.remove('hidden');
  areaOverlay.querySelector('[aria-pressed="true"]')?.focus();
}
function closeAreaPicker() {
  areaOverlay.classList.add('hidden');
  areaReturnFocus?.focus?.();
}

function initPlacePicker() {
  document.getElementById('btn-location')?.addEventListener('click', openAreaPicker);
  document.getElementById('btn-close-area')?.addEventListener('click', closeAreaPicker);
  areaOverlay.addEventListener('click', (e) => {
    if (e.target === areaOverlay) return closeAreaPicker();
    const pl = e.target.closest('[data-pick-place]');
    if (pl) { setChoice({ place: pl.dataset.pickPlace, area: '' }); return; }
    const ar = e.target.closest('[data-pick-area]');
    if (ar) { setChoice({ place: currentChoice().place.id, area: ar.dataset.pickArea }); closeAreaPicker(); rerunIfShowing(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !areaOverlay.classList.contains('hidden')) closeAreaPicker(); });
  document.addEventListener('click', (e) => { if (e.target.closest('[data-open-area]')) openAreaPicker(); });
  document.querySelectorAll('[data-place]').forEach((b) => b.addEventListener('click', () => setChoice({ place: b.dataset.place, area: '' })));
  document.getElementById('area-select')?.addEventListener('change', (e) => setChoice({ place: currentChoice().place.id, area: e.target.value }));
  onPlaceChange(renderPlaceUi);
  peersReady.then(({ places }) => { placesList = places?.places || []; renderPlaceUi(); });
}

/** After a new area is chosen from the empty state, search again for the same medicine. */
function rerunIfShowing() {
  if (!resultsSection.classList.contains('hidden') && searchInput.value.trim() && !busy) searchForm.requestSubmit();
}

// ── View as: Patient | Pharmacist ─────────────────────────────────────────────

async function initViewAs() {
  const overlay = document.getElementById('pharmacist-overlay');
  const list = document.getElementById('pharmacist-list');
  let back = null;
  const close = () => { overlay.classList.add('hidden'); back?.focus?.(); };
  document.getElementById('btn-close-pharmacist').addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !overlay.classList.contains('hidden')) close(); });
  document.getElementById('viewas-pharmacist').addEventListener('click', async () => {
    back = document.activeElement;
    const { peers } = await peersReady;
    const first = pharmacistTarget();
    const pharmacies = peers.filter((p) => p.pharmacy).sort((a, b) => (b.slot === first?.slot) - (a.slot === first?.slot));
    list.replaceChildren(...pharmacies.map((p) => {
      const a = document.createElement('a');
      a.className = 'area-item';
      a.href = new URL('dashboard.html#requests', p.base).href;
      a.target = 'ml-pharmacist';
      a.rel = 'noopener';
      a.textContent = `${p.label}, ${p.area}${p.slot === first?.slot ? ' (your request)' : ''}`;
      a.addEventListener('click', close);
      return a;
    }));
    document.getElementById('pharmacist-place').textContent = currentChoice().place?.name || '';
    overlay.classList.remove('hidden');
    list.querySelector('a')?.focus();
  });
  // First view only: say what the switch is for.
  const hint = document.getElementById('viewas-hint');
  try {
    if (hint && !localStorage.getItem('ml_view_hint_seen')) {
      hint.hidden = false;
      localStorage.setItem('ml_view_hint_seen', '1');
      document.getElementById('btn-hint-close')?.addEventListener('click', () => { hint.hidden = true; });
    }
  } catch {}
}

// ── Holds: this browser's requests ────────────────────────────────────────────

const PHASE_TEXT = {
  sending: 'Requested', waiting: 'Waiting for the pharmacist', held: 'Held', declined: 'Not available', expired: 'Expired', failed: 'Not sent',
};
async function renderHolds() {
  const list = document.getElementById('holds-list');
  if (!list) return;
  const holds = listHolds();
  document.getElementById('holds-empty').hidden = holds.length > 0;
  const render = (items) => {
    list.innerHTML = items.map((h) => `
      <div class="hold-row" role="listitem">
        <p class="hold-row-h">${escapeHtml(h.item)} at ${escapeHtml(h.pharmacy)}</p>
        ${progressHtml(h.phase)}
        <p class="hold-row-sub">${h.phase === 'held' && h.held_until ? `Held for you until ${escapeHtml(kanoTime(h.held_until))}. You pay at the pharmacy.` : escapeHtml(PHASE_TEXT[h.phase] || '')}${h.pick_up_by && h.phase !== 'held' ? ` · pick up by ${escapeHtml(kanoTime(h.pick_up_by))}` : ''}</p>
      </div>`).join('');
  };
  render(holds);
  const { holdsApi } = await peersReady;
  render(await Promise.all(holds.map((h) => refreshHold(h, holdsApi))));
}

// ── First visit: a short guide, never a blocker ───────────────────────────────

function initIntro() {
  const intro = document.getElementById('intro');
  if (!intro) return;
  const cards = [...intro.querySelectorAll('.intro-card')];
  const dots = document.getElementById('intro-step');
  let i = 0;
  const show = (n) => {
    i = Math.max(0, Math.min(cards.length - 1, n));
    cards.forEach((c, k) => { c.hidden = k !== i; });
    dots.textContent = `${i + 1} of ${cards.length}`;
    document.getElementById('btn-intro-next').textContent = i === cards.length - 1 ? 'Try a search' : 'Next';
    document.getElementById('btn-intro-back').hidden = i === 0;
  };
  const close = () => { intro.hidden = true; try { localStorage.setItem('ml_intro_seen', '1'); } catch {} };
  const open = () => { intro.hidden = false; show(0); intro.querySelector('.intro-card:not([hidden]) h2')?.focus(); };
  document.getElementById('btn-intro-next').addEventListener('click', () => {
    if (i < cards.length - 1) return show(i + 1);
    close(); searchInput.focus();
  });
  document.getElementById('btn-intro-back').addEventListener('click', () => show(i - 1));
  document.getElementById('btn-intro-skip').addEventListener('click', close);
  let seen = false;
  try { seen = !!localStorage.getItem('ml_intro_seen'); } catch {}
  if (new URLSearchParams(location.search).has('intro') || location.hash === '#intro') open();
  else if (!seen) { intro.hidden = false; show(0); }
}

// ── Bottom nav and #holds / #search ───────────────────────────────────────────

function route() {
  const holds = document.getElementById('holds-section');
  const isHolds = location.hash === '#holds';
  holds.hidden = !isHolds;
  document.querySelectorAll('.bottomnav a').forEach((a) => {
    const target = a.getAttribute('href');
    const on = isHolds ? target === '#holds' : (location.hash === '#search' ? target === '#search' : target === './');
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (isHolds) { renderHolds(); holds.scrollIntoView({ block: 'start' }); document.getElementById('holds-h')?.focus(); }
  if (location.hash === '#search') { searchInput.focus(); searchInput.scrollIntoView({ block: 'center' }); }
}
window.addEventListener('hashchange', route);
window.addEventListener('ml-hold-saved', () => { if (location.hash === '#holds') renderHolds(); });

// ── Bootstrap ─────────────────────────────────────────────────────────────────

initTrace();
fetch('data/register-meta.json').then((r) => (r.ok ? r.json() : null)).then(setRegisterMeta).catch(() => {});
initConsent();
initPlacePicker();
initViewAs();
initIntro();
route();
// Links from other pages: ?view=pharmacist opens the pharmacist list, #place the place picker.
peersReady.then(() => {
  if (new URLSearchParams(location.search).get('view') === 'pharmacist') document.getElementById('viewas-pharmacist').click();
  if (location.hash === '#place') openAreaPicker();
});
peersReady.then(({ peers, holdsApi }) => initHold({ getRows: () => currentRows, peers, holdsApi }));
searchForm.addEventListener('submit', handleSearch);

// The runtime boots in site.js; watch its trace once it is up.
(function waitForRuntime(tries = 0) {
  if (window.__nsweb?.trace) { watchRuntimeTrace(window.__nsweb.trace); return; }
  if (tries < 200) setTimeout(() => waitForRuntime(tries + 1), 100);
}());
