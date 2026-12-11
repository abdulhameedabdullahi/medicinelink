/**
 * MedicineLink patient app — main entry point.
 *
 * Integrates with the nsdeploy browser runtime (Phase 1).
 * Until then, loadPeerNetwork / callAgent are stubs that show the
 * cross-origin flow and populate the trace panel.
 *
 * TODO Phase 1: replace callAgent stub with nsdeploy runtime.
 */

import { getSettings, initSettings, openSettings } from './settings.js';
import { addTrace, clearTrace, initTrace } from './trace.js';
import { initConsent, requestConsent, clearConsent } from './consent.js';
import { renderResults, applySort, applyFilter, renderParsedChips } from './results.js';

const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const btnSearch = document.getElementById('btn-search');
const resultsSection = document.getElementById('results-section');
const resultsBody = document.getElementById('results-body');
const parsedChipsEl = document.getElementById('parsed-chips');
const sortSelect = document.getElementById('sort-select');
const filterInstock = document.getElementById('filter-instock');
const keyBanner = document.getElementById('key-banner');
const keyPill = document.getElementById('key-status');

const TIMEOUT_MS = 10000;

let currentResults = [];

// ── Key status ────────────────────────────────────────────────────────────────

function updateKeyStatus() {
  const { key } = getSettings();
  const hasKey = Boolean(key);
  searchInput.disabled = !hasKey;
  btnSearch.disabled = !hasKey;
  keyBanner.classList.toggle('hidden', hasKey);
  keyPill.textContent = hasKey ? 'Key set ✓' : 'No key set';
  keyPill.className = 'key-pill ' + (hasKey ? 'key-ok' : 'key-missing');
}

// ── Cross-origin network loading ──────────────────────────────────────────────

async function loadLinks() {
  try {
    const r = await fetch('./links.json');
    if (!r.ok) throw new Error(`links.json returned ${r.status}`);
    return await r.json();
  } catch (e) {
    addTrace({ type: 'network-error', origin: window.location.origin, name: 'links.json', error: e.message });
    return {};
  }
}

/**
 * Load a peer network by exact name from its origin.
 * Spec rule: fetch agent-manifest.json from origin, find the entry
 * whose "name" matches the last path segment of the peer URL, fail if none.
 */
async function loadPeerNetwork(name, peerUrl) {
  const origin = new URL(peerUrl).origin;
  const networkName = peerUrl.split('/').at(-1);

  addTrace({ type: 'load-network', origin, name: networkName });

  try {
    const manifestRes = await fetch(`${origin}/agent-manifest.json`, { mode: 'cors' });
    if (!manifestRes.ok) throw new Error(`manifest HTTP ${manifestRes.status}`);

    const manifest = await manifestRes.json();
    const entry = manifest.networks?.find(n => n.name === networkName);
    if (!entry) throw new Error(`Network "${networkName}" not in manifest — found: ${manifest.networks?.map(n => n.name).join(', ') || 'none'}`);

    const networkRes = await fetch(`${origin}/${entry.hocon}`, { mode: 'cors' });
    if (!networkRes.ok) throw new Error(`network file HTTP ${networkRes.status}`);

    const networkDef = await networkRes.json();
    addTrace({ type: 'network-loaded', origin, name: networkName, agentCount: networkDef.agents?.length ?? 0 });
    return { origin, name: networkName, definition: networkDef };

  } catch (err) {
    addTrace({ type: 'network-error', origin, name: networkName, error: err.message });
    return null;
  }
}

// ── Agent calling (nsdeploy stub) ─────────────────────────────────────────────

/**
 * Call a named agent on a loaded peer network.
 *
 * Phase 1 TODO: replace body with nsdeploy runtime call.
 * The runtime will:
 *   1. Find the agent by name in peer.definition.agents
 *   2. Build the prompt from the agent's instructions + args
 *   3. Call the LLM via the configured provider (key from settings, never shared with peers)
 *   4. Execute any tool calls, respecting sly_data_policy and depth/call limits
 *   5. Return the structured result
 */
async function callAgent(peer, agentName, args) {
  const { key, provider, model } = getSettings();
  if (!key) throw new Error('No API key — open Settings to add one');

  const start = Date.now();
  addTrace({ type: 'call-start', origin: peer.origin, agent: agentName, args });

  // --- STUB: remove and wire nsdeploy here ---
  // Pretend the peer returned a stub result so the UI renders
  await new Promise(r => setTimeout(r, 300 + Math.random() * 400));
  const result = {
    _stub: true,
    pharmacy_id: peer.name,
    pharmacy_name: peer.name.replace(/_/g, ' '),
    found: false,
    items: [],
    last_updated: new Date().toISOString(),
    message: 'nsdeploy runtime not yet integrated — Phase 1 task',
  };
  // -------------------------------------------

  addTrace({ type: 'call-end', origin: peer.origin, agent: agentName, duration: Date.now() - start });
  return result;
}

// ── Reservation modal ─────────────────────────────────────────────────────────

function initReservation() {
  const overlay = document.getElementById('reservation-overlay');
  const details = document.getElementById('reservation-details');

  document.addEventListener('click', e => {
    const btn = e.target.closest('.btn-reserve');
    if (!btn) return;

    const { pharmacyName, pharmacyPhone, pharmacyWhatsapp, medicine, strength, form, price } = btn.dataset;
    details.innerHTML = `
      <dl>
        <dt>Pharmacy</dt><dd>${esc(pharmacyName)}</dd>
        <dt>Medicine</dt><dd>${esc(medicine)}${strength ? ' ' + esc(strength) : ''}${form ? ' ' + esc(form) : ''}</dd>
        ${price ? `<dt>Price</dt><dd>${esc(price.includes('₦') || isNaN(Number(price)) ? price : '₦' + Number(price).toLocaleString())}</dd>` : ''}
      </dl>`;

    overlay.classList.remove('hidden');
    overlay.dataset.phone = pharmacyPhone || '';
    overlay.dataset.whatsapp = pharmacyWhatsapp || '';
    overlay.dataset.medicine = medicine || '';
    overlay.dataset.pharmacy = pharmacyName || '';
  });

  document.getElementById('btn-confirm-reservation').addEventListener('click', () => {
    const wa = overlay.dataset.whatsapp || overlay.dataset.phone;
    if (!wa) { alert('No contact number for this pharmacy.'); return; }
    const medicine = overlay.dataset.medicine;
    const pharmacy = overlay.dataset.pharmacy;
    const msg = encodeURIComponent(`Hello, I would like to reserve ${medicine} at ${pharmacy}. Is it available?`);
    const phone = wa.replace(/\D/g, '');
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
    overlay.classList.add('hidden');
  });

  document.getElementById('btn-cancel-reservation').addEventListener('click', () => overlay.classList.add('hidden'));
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.add('hidden'); });
}

// ── Main search ───────────────────────────────────────────────────────────────

async function handleSearch(event) {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query) return;

  btnSearch.disabled = true;
  btnSearch.textContent = 'Searching…';
  currentResults = [];
  clearTrace();
  clearConsent();
  resultsSection.classList.remove('hidden');
  resultsBody.innerHTML = '<tr><td colspan="7" class="loading">Contacting pharmacies…</td></tr>';
  parsedChipsEl.innerHTML = '';

  addTrace({ type: 'search-start', query });

  try {
    const links = await loadLinks();
    const pharmacyEntries = Object.entries(links).filter(([k]) => k.startsWith('pharmacy_'));
    const checkerUrl = links.nafdac_checker;

    // Consent + network load per pharmacy, in parallel
    const loaded = await Promise.all(
      pharmacyEntries.map(async ([name, url]) => {
        const origin = new URL(url).origin;
        const granted = await requestConsent(origin, `Check medicine stock at ${name.replace(/_/g, ' ')}`);
        if (!granted) return { name, skipped: true };
        const peer = await loadPeerNetwork(name, url);
        return { name, url, peer };
      })
    );

    // Query each pharmacy with per-request timeout
    const pharmacyResults = await Promise.all(
      loaded.map(async ({ name, url, peer, skipped }) => {
        if (skipped) return { pharmacy_id: name, pharmacy_name: name.replace(/_/g, ' '), skipped: true, skip_reason: 'consent-denied' };
        if (!peer) return { pharmacy_id: name, pharmacy_name: name.replace(/_/g, ' '), error: 'This pharmacy\'s agent could not be loaded (see trace)' };

        try {
          return await Promise.race([
            callAgent(peer, 'stock', { medicine: query }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('No answer in time')), TIMEOUT_MS)),
          ]);
        } catch (err) {
          return { pharmacy_id: name, pharmacy_name: name.replace(/_/g, ' '), error: err.message };
        }
      })
    );

    // Check NAFDAC registration for found items
    if (checkerUrl) {
      const checkerOrigin = new URL(checkerUrl).origin;
      const granted = await requestConsent(checkerOrigin, 'Check NAFDAC registration status');
      if (granted) {
        const checker = await loadPeerNetwork('nafdac_checker', checkerUrl);
        if (checker) {
          // Run checker in parallel for all found items
          await Promise.all(
            pharmacyResults
              .filter(r => r.found && r.items?.length)
              .map(async r => {
                try {
                  const med = r.items[0];
                  const checkResult = await callAgent(checker, 'register_lookup', {
                    medicine: med.medicine_name,
                    strength: med.strength,
                    form: med.form,
                    nafdac_number: med.nafdac_number,
                  });
                  r.nafdac_status = checkResult.status ?? 'unknown';
                  r.nafdac_matches = checkResult.matches ?? [];
                  r.nafdac_snapshot_date = checkResult.snapshot_date;
                } catch {
                  r.nafdac_status = 'unknown';
                }
              })
          );
        }
      }
    }

    // Render parsed chips (stub — real version comes from request_parser agent)
    renderParsedChips({ medicine_name: query }, parsedChipsEl);

    currentResults = pharmacyResults;
    renderResults(applySort(pharmacyResults, sortSelect.value), resultsBody);

  } catch (err) {
    addTrace({ type: 'network-error', origin: window.location.origin, name: 'search', error: err.message });
    resultsBody.innerHTML = `<tr><td colspan="7" class="error-state">Search failed: ${esc(err.message)}</td></tr>`;
  } finally {
    addTrace({ type: 'search-end' });
    btnSearch.disabled = false;
    btnSearch.textContent = 'Search';
  }
}

// ── Sort / filter ─────────────────────────────────────────────────────────────

function rerender() {
  if (!currentResults.length) return;
  const filtered = filterInstock.checked ? applyFilter(currentResults, 'instock') : currentResults;
  renderResults(applySort(filtered, sortSelect.value), resultsBody);
}

sortSelect.addEventListener('change', rerender);
filterInstock.addEventListener('change', rerender);

// ── Example searches ──────────────────────────────────────────────────────────

document.querySelectorAll('.btn-example').forEach(btn => {
  btn.addEventListener('click', () => { searchInput.value = btn.textContent.trim(); searchInput.focus(); });
});

// ── Bootstrap ─────────────────────────────────────────────────────────────────

initTrace();
initSettings();
initConsent();
initReservation();
updateKeyStatus();
document.addEventListener('settings-changed', updateKeyStatus);
searchForm.addEventListener('submit', handleSearch);

document.getElementById('btn-settings').addEventListener('click', openSettings);
document.getElementById('btn-open-settings').addEventListener('click', openSettings);

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
