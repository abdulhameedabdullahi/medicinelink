import { addTrace, clearTrace, initTrace, openTrace, setLive } from './trace.js';
import { renderResults, renderLoading, renderEmpty, renderError, renderNotice, applySort, applyFilter, renderParsedChips, renderResultsHeading, setRegisterMeta } from './results.js';
import { REGISTER_LIMIT } from '../brand/register-wording.js';
import { initConsent } from './consent.js';
import { BUSY_MESSAGE } from '../brand/quiet-chat.js';

const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const btnSearch = document.getElementById('btn-search');
const resultsSection = document.getElementById('results-section');
const resultsBody = document.getElementById('results-body');
const parsedChipsEl = document.getElementById('parsed-chips');
const sortSelect = document.getElementById('sort-select');
const filterInstock = document.getElementById('filter-instock');
const headingEl = document.getElementById('results-heading');
const sublineEl = document.getElementById('results-subline');
const disclaimerEl = document.getElementById('results-disclaimer');
const teaserEl = document.getElementById('trace-teaser');

let currentResults = [];
let searchStartTime = null;

// ── ml-show-results: site action populates the table ─────────────────────────

document.addEventListener('ml-show-results', (e) => {
  const { query, results } = e.detail;
  currentResults = results.map(r => ({
    pharmacy_id: r.pharmacy_name?.toLowerCase().replace(/\s+/g, '_'),
    pharmacy_name: r.pharmacy_name,
    medicine_name: r.medicine_name,
    strength: r.strength || '',
    form: r.form || '',
    found: r.availability !== 'out' && r.availability !== 'unknown',
    items: [{
      medicine_name: r.medicine_name,
      strength: r.strength || '',
      form: r.form || '',
      availability: r.availability,
      price_ngn: r.price_ngn,
      prescription_only: r.prescription_only,
      nafdac_number: r.nafdac_number,
    }],
    availability: r.availability,
    price_ngn: r.price_ngn,
    prescription_only: r.prescription_only,
    nafdac_number: r.nafdac_number,
    pharmacy_phone: r.pharmacy_phone,
    pharmacy_whatsapp: r.pharmacy_whatsapp,
    ...(r.pharmacy_address && { address: r.pharmacy_address }),
    ...(r.last_updated && { last_updated: r.last_updated }),
    ...(r.nafdac_status && { nafdac_status: r.nafdac_status }),
    ...(r.demo && { demo: r.demo }),
  }));

  const inStockCount = currentResults.filter(r => r.found && r.items?.[0]?.availability !== 'out').length;

  renderParsedChips({ medicine_name: query }, parsedChipsEl);
  renderResults(applySort(currentResults, sortSelect.value), resultsBody);
  renderResultsHeading(inStockCount, currentResults.length, headingEl, sublineEl);

  const isDemo = currentResults.some(r => r.demo);
  if (disclaimerEl) {
    disclaimerEl.textContent = (isDemo ? 'Sample data. ' : '') +
      REGISTER_LIMIT;
    disclaimerEl.classList.remove('hidden');
  }

  saveRecent(query, inStockCount);
});

// ── ml-request-reservation: site action triggers reservation modal ────────────

document.addEventListener('ml-request-reservation', (e) => {
  const args = e.detail;
  const overlay = document.getElementById('reservation-overlay');
  const details = document.getElementById('reservation-details');
  if (!overlay || !details) return;

  details.innerHTML = `
    <dl>
      <dt>Pharmacy</dt><dd>${esc(args.pharmacy_name)}</dd>
      <dt>Medicine</dt><dd>${esc(args.medicine_name)}${args.strength ? ' ' + esc(args.strength) : ''}${args.form ? ' ' + esc(args.form) : ''}</dd>
      ${args.price_ngn ? `<dt>Price</dt><dd>₦${Number(args.price_ngn).toLocaleString()}</dd>` : ''}
    </dl>`;

  overlay.dataset.phone = args.pharmacy_phone || '';
  overlay.dataset.whatsapp = args.pharmacy_whatsapp || '';
  overlay.dataset.medicine = args.medicine_name || '';
  overlay.dataset.pharmacy = args.pharmacy_name || '';
  overlay.classList.remove('hidden');
});

// ── Reservation modal ─────────────────────────────────────────────────────────

function initReservation() {
  const overlay = document.getElementById('reservation-overlay');
  const details = document.getElementById('reservation-details');
  const previewEl = document.getElementById('reservation-preview');
  const qtyDisplay = document.getElementById('qty-display');
  const nameInput = document.getElementById('reservation-name');
  let qty = 1;

  function buildMessage() {
    const medicine = overlay.dataset.medicine || '';
    const pharmacy = overlay.dataset.pharmacy || '';
    const name = nameInput?.value.trim();
    const qtyStr = qty > 1 ? ` × ${qty}` : '';
    return `Hello${name ? ', my name is ' + name : ''}, I would like to reserve ${medicine}${qtyStr} at ${pharmacy}. Is it available?`;
  }

  function refreshPreview() {
    if (previewEl) previewEl.textContent = buildMessage();
  }

  function openOverlay() {
    qty = 1;
    if (qtyDisplay) qtyDisplay.textContent = '1';
    if (nameInput) nameInput.value = '';
    overlay.classList.remove('hidden');
    refreshPreview();
    nameInput?.focus();
  }

  document.getElementById('btn-qty-down')?.addEventListener('click', () => {
    if (qty > 1) { qty--; if (qtyDisplay) qtyDisplay.textContent = qty; refreshPreview(); }
  });
  document.getElementById('btn-qty-up')?.addEventListener('click', () => {
    if (qty < 99) { qty++; if (qtyDisplay) qtyDisplay.textContent = qty; refreshPreview(); }
  });
  nameInput?.addEventListener('input', refreshPreview);

  document.addEventListener('click', e => {
    const btn = e.target.closest('.btn-reserve');
    if (!btn) return;

    const { pharmacyName, pharmacyPhone, pharmacyWhatsapp, medicine, strength, form, price } = btn.dataset;
    details.innerHTML = `
      <dl class="reservation-dl">
        <dt>Pharmacy</dt><dd>${esc(pharmacyName)}</dd>
        <dt>Medicine</dt><dd>${esc(medicine)}${strength ? ' ' + esc(strength) : ''}${form ? ' ' + esc(form) : ''}</dd>
        ${price ? `<dt>Price</dt><dd>${esc(price.includes('₦') || isNaN(Number(price)) ? price : '₦' + Number(price).toLocaleString())}</dd>` : ''}
      </dl>`;

    overlay.dataset.phone = pharmacyPhone || '';
    overlay.dataset.whatsapp = pharmacyWhatsapp || '';
    overlay.dataset.medicine = `${esc(medicine)}${strength ? ' ' + esc(strength) : ''}${form ? ' ' + esc(form) : ''}`;
    overlay.dataset.pharmacy = pharmacyName || '';
    openOverlay();
  });

  document.getElementById('btn-confirm-reservation').addEventListener('click', () => {
    const wa = overlay.dataset.whatsapp || overlay.dataset.phone;
    const phone = (wa || '').replace(/\D/g, '');
    if (!phone) return;
    const msg = encodeURIComponent(buildMessage());
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
    overlay.classList.add('hidden');
  });

  document.getElementById('btn-cancel-reservation').addEventListener('click', () => overlay.classList.add('hidden'));
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.add('hidden'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !overlay.classList.contains('hidden')) overlay.classList.add('hidden'); });
}

// ── Trace teaser bar ──────────────────────────────────────────────────────────

function updateTraceTeaser() {
  if (!teaserEl || !currentResults.length) {
    teaserEl?.classList.add('hidden');
    return;
  }

  const answered = currentResults.filter(r => !r.error && !r.skipped).length;
  const elapsed = searchStartTime ? ((Date.now() - searchStartTime) / 1000).toFixed(1) : null;
  const elapsedStr = elapsed ? ` in ${elapsed} s` : '';
  const pharmStr = `${answered} ${answered !== 1 ? 'pharmacies' : 'pharmacy'} and the registration checker`;

  teaserEl.classList.remove('hidden');
  teaserEl.innerHTML = `
    <div class="trace-teaser-inner">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--ml-dark-ok)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>
        <path d="M12 7v5M12 12l-5.5 5.5M12 12l5.5 5.5"/>
      </svg>
      <div class="trace-teaser-text">
        <span class="trace-teaser-main">${esc(String(answered))} agent${answered !== 1 ? 's' : ''} answered${esc(elapsedStr)}</span>
        <span class="trace-teaser-sub">${esc(pharmStr)}</span>
      </div>
      <button type="button" class="trace-teaser-link" id="btn-open-trace">Trace</button>
    </div>`;

  document.getElementById('btn-open-trace')?.addEventListener('click', () => openTrace());
}

// ── Trace links in failure cards ──────────────────────────────────────────────

document.addEventListener('click', e => {
  if (!e.target.closest('.btn-trace-link')) return;
  openTrace();
});

// ── Main search ───────────────────────────────────────────────────────────────

async function handleSearch(event) {
  event.preventDefault();
  const query = searchInput.value.trim();
  if (!query) return;

  btnSearch.disabled = true;
  btnSearch.textContent = 'Searching…';
  searchStartTime = Date.now();
  currentResults = [];
  clearTrace();
  setLive(true);
  resultsSection.classList.remove('hidden');
  renderLoading(resultsBody);
  parsedChipsEl.innerHTML = '';
  if (teaserEl) teaserEl.classList.add('hidden');
  if (disclaimerEl) disclaimerEl.classList.add('hidden');
  if (headingEl) headingEl.textContent = 'Searching…';

  addTrace({ type: 'search-start', query });

  try {
    const engine = window.__nsweb?.engine;
    if (!engine) {
      renderNotice(resultsBody, 'Agent runtime is loading — please try again in a moment.');
      if (headingEl) headingEl.textContent = '';
      return;
    }
    const result = await engine.runTurn(query);
    addTrace({ type: 'search-end', answerLength: result?.text?.length ?? 0 });
    // The model route answers with this plain message when it is busy: say so, rather
    // than "no results", which would wrongly suggest no pharmacy has the medicine.
    if (!currentResults.length && String(result?.text || '').includes(BUSY_MESSAGE)) {
      renderNotice(resultsBody, BUSY_MESSAGE);
      if (headingEl) headingEl.textContent = '';
    } else if (!currentResults.length) {
      renderEmpty(resultsBody);
      if (headingEl) headingEl.textContent = 'No results';
    }
  } catch (err) {
    addTrace({ type: 'search-error', error: err.message });
    if (currentResults.length) renderResults(applySort(currentResults, sortSelect.value), resultsBody, { partialError: true });
    else renderError(resultsBody);
    if (headingEl && !currentResults.length) headingEl.textContent = '';
  } finally {
    btnSearch.disabled = false;
    btnSearch.textContent = 'Search';
    setLive(false);
    if (currentResults.length) updateTraceTeaser();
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

// ── Recent searches ───────────────────────────────────────────────────────────

const RECENT_KEY = 'ml_recent_searches';
const MAX_RECENT = 5;

function saveRecent(query, inStockCount) {
  const list = loadRecentRaw();
  const updated = [{ q: query, n: inStockCount, ts: Date.now() }, ...list.filter(r => r.q !== query)].slice(0, MAX_RECENT);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(updated)); } catch {}
  renderRecent();
}

function loadRecentRaw() {
  try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; }
}

function renderRecent() {
  const list = loadRecentRaw();
  const section = document.getElementById('recent-section');
  const container = document.getElementById('recent-list');
  if (!section || !container) return;
  if (!list.length) { section.hidden = true; return; }
  section.hidden = false;
  container.innerHTML = list.map(r => `
    <button class="recent-item" type="button" data-query="${esc(r.q)}">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
      </svg>
      <span class="recent-query">${esc(r.q)}</span>
      ${r.n > 0 ? `<span class="recent-count">${r.n} in stock</span>` : ''}
    </button>`).join('');

  container.querySelectorAll('.recent-item').forEach(btn => {
    btn.addEventListener('click', () => {
      searchInput.value = btn.dataset.query;
      searchForm.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    });
  });
}

// ── Area picker ───────────────────────────────────────────────────────────────

function initAreaPicker() {
  const overlay = document.getElementById('area-overlay');
  const closeBtn = document.getElementById('btn-close-area');
  const locationBtn = document.getElementById('btn-location');
  const locationLabel = document.getElementById('location-label');
  if (!overlay) return;

  locationBtn?.addEventListener('click', () => overlay.classList.remove('hidden'));
  closeBtn?.addEventListener('click', () => overlay.classList.add('hidden'));
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.classList.add('hidden'); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !overlay.classList.contains('hidden')) overlay.classList.add('hidden'); });

  overlay.querySelectorAll('.area-item').forEach(btn => {
    btn.addEventListener('click', () => {
      if (locationLabel) {
        locationLabel.textContent = btn.dataset.area;
        locationBtn?.setAttribute('aria-label', `Change area: ${btn.dataset.area}`);
      }
      overlay.classList.add('hidden');
    });
  });
}

// ── Sort chips ────────────────────────────────────────────────────────────────

document.querySelectorAll('.sort-chip[data-sort]').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.sort-chip[data-sort]').forEach(c => c.setAttribute('aria-pressed', 'false'));
    chip.setAttribute('aria-pressed', 'true');
    sortSelect.value = chip.dataset.sort;
    rerender();
  });
});

document.getElementById('chip-instock')?.addEventListener('click', e => {
  const pressed = e.currentTarget.getAttribute('aria-pressed') === 'true';
  e.currentTarget.setAttribute('aria-pressed', String(!pressed));
  filterInstock.checked = !pressed;
  rerender();
});

document.getElementById('btn-map')?.addEventListener('click', () => {
  window.location.href = 'map.html';
});

// ── Bootstrap ─────────────────────────────────────────────────────────────────

initTrace();
fetch('data/register-meta.json').then((r) => (r.ok ? r.json() : null)).then(setRegisterMeta).catch(() => {});
initConsent();
initReservation();
initAreaPicker();
renderRecent();
searchForm.addEventListener('submit', handleSearch);

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
