import { initSettings, openSettings } from './settings.js';
import { addTrace, clearTrace, initTrace } from './trace.js';
import { renderResults, renderLoading, renderEmpty, renderError, renderNotice, applySort, applyFilter, renderParsedChips } from './results.js';

const searchForm = document.getElementById('search-form');
const searchInput = document.getElementById('search-input');
const btnSearch = document.getElementById('btn-search');
const resultsSection = document.getElementById('results-section');
const resultsBody = document.getElementById('results-body');
const parsedChipsEl = document.getElementById('parsed-chips');
const sortSelect = document.getElementById('sort-select');
const filterInstock = document.getElementById('filter-instock');

let currentResults = [];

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
  }));

  renderParsedChips({ medicine_name: query }, parsedChipsEl);
  renderResults(applySort(currentResults, sortSelect.value), resultsBody);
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
    const phone = (wa || '').replace(/\D/g, '');
    if (!phone) { return; }
    const medicine = overlay.dataset.medicine;
    const pharmacy = overlay.dataset.pharmacy;
    const msg = encodeURIComponent(`Hello, I would like to reserve ${medicine} at ${pharmacy}. Is it available?`);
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
  resultsSection.classList.remove('hidden');
  renderLoading(resultsBody);
  parsedChipsEl.innerHTML = '';

  addTrace({ type: 'search-start', query });

  try {
    const engine = window.__nsweb?.engine;
    if (!engine) {
      renderNotice(resultsBody, 'Agent runtime is loading — please try again in a moment.');
      return;
    }
    const result = await engine.runTurn(query);
    addTrace({ type: 'search-end', answerLength: result?.text?.length ?? 0 });
    if (!currentResults.length) {
      renderEmpty(resultsBody);
    }
  } catch (err) {
    addTrace({ type: 'search-error', error: err.message });
    if (currentResults.length) renderResults(applySort(currentResults, sortSelect.value), resultsBody, { partialError: true });
    else renderError(resultsBody);
  } finally {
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
initReservation();
searchForm.addEventListener('submit', handleSearch);
document.getElementById('btn-settings').addEventListener('click', openSettings);

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
