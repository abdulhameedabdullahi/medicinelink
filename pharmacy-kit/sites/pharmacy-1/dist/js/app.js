const STOCK = {
  out: { label: 'Out of stock', tone: 'bad' },
  few: { label: 'Few left', tone: 'warn' },
  plenty: { label: 'In stock', tone: 'ok' },
  unknown: { label: 'Not reported', tone: 'neutral' },
};

let allItems = [];

async function loadAndRenderStock() {
  const grid = document.getElementById('stock-grid');
  if (!grid) return;
  const searchWrap = document.getElementById('stock-search-wrap');
  const search = document.getElementById('stock-search');
  try {
    const r = await fetch('./stock.json');
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    const data = await r.json();
    allItems = Array.isArray(data.items) ? data.items : [];
    const privacy = data.privacy || {};
    if (privacy.listing === 'categories') {
      if (searchWrap) searchWrap.hidden = true;
      renderCategoryView(allItems, grid);
    } else {
      renderItems(grid, search ? search.value : '');
      if (search) search.addEventListener('input', () => renderItems(grid, search.value));
    }
  } catch (e) {
    grid.innerHTML = `<p class="stock-error">Could not load stock: ${esc(e && e.message)}</p>`;
  }
}

function renderItems(grid, query) {
  const q = String(query || '').trim().toLowerCase();
  const shown = q ? allItems.filter(item => searchText(item).includes(q)) : allItems;
  grid.innerHTML = '';
  for (const item of shown) grid.appendChild(buildStockCard(item));
  if (!allItems.length) grid.innerHTML = '<p class="stock-empty">No stock data available yet.</p>';
  else if (!shown.length) grid.innerHTML = '<p class="stock-empty">No matching medicines. Try a different spelling.</p>';
}

function searchText(item) {
  return [item.medicine_name, item.brand, item.strength, item.form]
    .map(v => String(v ?? '')).join(' ').toLowerCase();
}

function renderCategoryView(items, grid) {
  const byForm = {};
  for (const item of items) {
    const form = item.form || 'other';
    if (!byForm[form]) byForm[form] = { form, total: 0, available: 0 };
    byForm[form].total++;
    if (item.availability !== 'out') byForm[form].available++;
  }
  const cats = Object.values(byForm);
  if (!cats.length) {
    grid.innerHTML = '<p class="stock-empty">No stock data available yet.</p>';
    return;
  }
  grid.innerHTML = '';
  for (const cat of cats) {
    const card = document.createElement('div');
    card.className = 'stock-card';
    const label = cat.form === 'other'
      ? 'Other forms'
      : String(cat.form).charAt(0).toUpperCase() + String(cat.form).slice(1) + 's';
    const tone = cat.available > 0 ? 'ok' : 'bad';
    card.innerHTML = `
      <div class="stock-card-name">${esc(label)}</div>
      <div class="stock-card-pills">
        <span class="pill pill--${tone} stock-pill stock-${cat.available > 0 ? 'plenty' : 'out'}">${cat.available > 0 ? cat.available + ' available' : 'None in stock'}</span>
      </div>
      <div class="stock-card-strength">${cat.total} product${cat.total !== 1 ? 's' : ''} · ask the assistant for specific medicines</div>`;
    grid.appendChild(card);
  }
}

function buildStockCard(item) {
  const card = document.createElement('div');
  card.className = 'stock-card';
  const stock = STOCK[item.availability] || STOCK.unknown;
  const key = STOCK[item.availability] ? item.availability : 'unknown';
  const strengthForm = [item.strength, item.form].filter(Boolean).map(esc).join(' ');
  card.innerHTML = `
    <div class="stock-card-name">${esc(item.medicine_name)}${item.brand ? ` <small>(${esc(item.brand)})</small>` : ''}</div>
    ${strengthForm ? `<div class="stock-card-strength">${strengthForm}</div>` : ''}
    <div class="stock-card-pills">
      <span class="pill pill--${stock.tone} stock-pill stock-${key}">${esc(stock.label)}</span>
      <span class="pill pill--neutral">${esc(priceText(item))}</span>
      ${item.prescription_only ? '<span class="pill pill--neutral rx-tag">Prescription needed</span>' : ''}
    </div>
    ${item.nafdac_number ? `<div class="stock-card-nafdac">NAFDAC no. ${esc(item.nafdac_number)}</div>` : ''}`;
  return card;
}

// Plain text for the price pill. The caller escapes it.
function priceText(item) {
  if (item.price_policy === 'hidden') return 'Ask pharmacy';
  if (item.price_range) return String(item.price_range);
  const n = Number(item.price_ngn);
  if (item.price_ngn != null && item.price_ngn !== '' && isFinite(n) && n > 0) return `₦${n.toLocaleString('en-NG')}`;
  return 'Ask pharmacy';
}

loadAndRenderStock();

if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  document.querySelectorAll('[data-site-link="patient"]').forEach((a) => { a.href = 'http://localhost:8000/'; });
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
