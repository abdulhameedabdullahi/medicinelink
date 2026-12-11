async function loadAndRenderStock() {
  const grid = document.getElementById('stock-grid');
  if (!grid) return;
  try {
    const r = await fetch('./stock.json');
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    const data = await r.json();
    grid.innerHTML = '';
    const privacy = data.privacy || {};
    if (privacy.listing === 'categories') {
      renderCategoryView(data.items, grid);
    } else {
      for (const item of data.items) {
        grid.appendChild(buildStockCard(item));
      }
      if (!data.items.length) grid.innerHTML = '<p class="text-muted">No stock data available yet.</p>';
    }
  } catch (e) {
    grid.innerHTML = `<p style="color:#dc2626">Could not load stock: ${e.message}</p>`;
  }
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
    grid.innerHTML = '<p class="text-muted">No stock data available yet.</p>';
    return;
  }
  for (const cat of cats) {
    const card = document.createElement('div');
    card.className = 'stock-card';
    const label = cat.form === 'other'
      ? 'Other forms'
      : cat.form.charAt(0).toUpperCase() + cat.form.slice(1) + 's';
    card.innerHTML = `
      <div class="stock-card-name">${esc(label)}</div>
      <div class="stock-card-row">
        <span class="stock-pill stock-${cat.available > 0 ? 'plenty' : 'out'}">${cat.available > 0 ? cat.available + ' available' : 'None in stock'}</span>
      </div>
      <div class="stock-card-strength">${cat.total} product${cat.total !== 1 ? 's' : ''} · ask the assistant for specific medicines</div>`;
    grid.appendChild(card);
  }
}

function buildStockCard(item) {
  const card = document.createElement('div');
  card.className = 'stock-card';
  const avail = item.availability || 'unknown';
  card.innerHTML = `
    <div class="stock-card-name">${esc(item.medicine_name)}${item.brand ? ` <small>(${esc(item.brand)})</small>` : ''}</div>
    <div class="stock-card-strength">${esc(item.strength || '')} ${esc(item.form || '')}</div>
    <div class="stock-card-row">
      <span class="stock-pill stock-${esc(avail)}">${stockLabel(avail)}</span>
      ${priceDisplay(item)}
    </div>
    ${item.prescription_only ? '<div style="margin-top:6px"><span class="rx-tag">Rx required</span></div>' : ''}`;
  return card;
}

function priceDisplay(item) {
  if (item.price_policy === 'hidden') return '<span class="price-on-request">Price on request</span>';
  if (item.price_range) return `<span>${esc(item.price_range)}</span>`;
  if (item.price_ngn) return `<span>₦${Number(item.price_ngn).toLocaleString()}</span>`;
  return '';
}

loadAndRenderStock();

function stockLabel(a) {
  return { plenty: 'In stock', few: 'Few left', out: 'Out of stock' }[a] ?? 'Unknown';
}
function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
