const STOCK = {
  out: { label: 'Out of stock', tone: 'bad' },
  few: { label: 'Few left', tone: 'warn' },
  plenty: { label: 'In stock', tone: 'ok' },
  unknown: { label: 'Not reported', tone: 'neutral' },
};

import { loadStock, loadProfile } from './stock-actions.js';
import { ageText } from './chat-core.js';

let allItems = [];
const BASE = new URL('../', import.meta.url);

async function loadAndRenderStock() {
  const grid = document.getElementById('stock-grid');
  if (!grid) return;
  const searchWrap = document.getElementById('stock-search-wrap');
  const search = document.getElementById('stock-search');
  try {
    // The list the pharmacist last published, else this site's stock.json.
    const data = await loadStock(BASE);
    const count = document.getElementById('stock-count');
    if (count) count.textContent = String((data.items || []).length);
    const updated = document.getElementById('stock-updated');
    const age = ageText(data.last_updated);
    if (updated && age) updated.textContent = `Updated ${age} ·`;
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
    <h3 class="stock-card-name">${esc(item.medicine_name)}${item.brand ? ` <small>(${esc(item.brand)})</small>` : ''}</h3>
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

// Listing details the pharmacist published (hours, phone, colour) replace the built-in ones.
loadProfile(BASE).then((p) => {
  if (!p.listing_published) return;
  const set = (id, text) => { const n = document.getElementById(id); if (n && text) n.textContent = text; };
  const hours = p.open_24h ? 'Open 24 hours' : `Mon–Sat ${p.hours?.['mon-sat'] || ''} · Sun ${p.hours?.sun || ''}`;
  set('hero-hours', hours);
  set('contact-hours-week', p.hours?.['mon-sat']);
  set('contact-hours-sun', p.hours?.sun);
  set('contact-phone', p.phone);
  set('contact-wa', p.whatsapp);
  for (const id of ['hero-call', 'contact-phone']) { const a = document.getElementById(id); if (a && p.phone) a.href = `tel:${p.phone.replace(/\s/g, '')}`; }
  for (const id of ['hero-wa', 'contact-wa']) { const a = document.getElementById(id); if (a && p.whatsapp) a.href = `https://wa.me/${p.whatsapp.replace(/\D/g, '')}`; }
  if (/^#[0-9a-f]{6}$/i.test(p.accent || '')) {
    document.documentElement.style.setProperty('--ph-accent', p.accent);
    document.documentElement.style.setProperty('--color-accent', p.accent);
    document.documentElement.style.setProperty('--ml-accent', p.accent);
  }
}).catch(() => {});

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
