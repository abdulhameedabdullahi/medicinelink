import { registerStatusLabel } from '../brand/register-wording.js';
// Pharmacy data comes from independent third-party sites. Every
// pharmacy-supplied value must go through escapeHtml() before it is placed in
// innerHTML or in an attribute. Labels and class names below come from fixed
// lookup tables, never from pharmacy text.
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const NAIRA = '₦';
const EN_DASH = '–';

const STOCK = {
  out:     { label: 'Not in stock', tone: 'neutral' },
  few:     { label: 'Few left',     tone: 'warn' },
  plenty:  { label: 'In stock',     tone: 'ok' },
  unknown: { label: 'Not reported', tone: 'neutral' },
};

const NAFDAC_TONE = { registered: 'ok', not_found: 'bad', ambiguous: 'warn', expired: 'warn' };

// The register this network reads: data/register-meta.json, written by
// scripts/import-register.mjs. Until it loads, statuses read as the sample register.
let registerMeta = { sample: true, snapshot_date: null };
export function setRegisterMeta(meta) { if (meta) registerMeta = meta; }

function nafdacPill(status) {
  const known = Object.hasOwn(NAFDAC_TONE, status);
  return { label: known ? registerStatusLabel(registerMeta, status) : 'Not checked', tone: known ? NAFDAC_TONE[status] : 'neutral' };
}

const SHIELD_ICON =
  '<svg class="pill-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<path d="M8 1.5l5 2v4c0 3-2.1 5.4-5 7-2.9-1.6-5-4-5-7v-4l5-2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
  '</svg>';

// ── Rendering ────────────────────────────────────────────────────────────────

export function renderResults(results, container, opts = {}) {
  container.removeAttribute('aria-busy');
  container.innerHTML = '';
  const list = results || [];

  if (opts.partialError && !list.length) {
    container.insertAdjacentHTML('beforeend', errorBlock());
    return;
  }
  if (!list.length) {
    container.insertAdjacentHTML('beforeend', emptyBlock());
    return;
  }

  if (opts.partialError) {
    container.insertAdjacentHTML('beforeend', errorBlock());
  }
  for (const r of list) {
    container.insertAdjacentHTML('beforeend', buildCard(r));
  }
}

export function renderLoading(container) {
  container.setAttribute('aria-busy', 'true');
  const skeleton = `
    <div class="result-card result-card--skeleton" aria-hidden="true">
      <div class="card-head">
        <div class="card-row" style="gap:10px">
          <div class="skeleton" style="width:44px;height:44px;border-radius:14px;flex-shrink:0"></div>
          <div style="flex:1">
            <div class="skeleton skeleton--line" style="width:60%;margin:0"></div>
            <div class="skeleton skeleton--line" style="width:40%;margin:4px 0 0"></div>
          </div>
          <div class="skeleton" style="width:64px;height:20px;margin:0;border-radius:8px"></div>
        </div>
        <div class="skeleton skeleton--pills" style="margin-top:10px"></div>
      </div>
      <div class="card-body">
        <div class="skeleton skeleton--button"></div>
      </div>
    </div>`;
  container.innerHTML =
    '<div class="visually-hidden" role="listitem">Contacting pharmacies…</div>' + skeleton.repeat(3);
}

export function renderEmpty(container) {
  container.removeAttribute('aria-busy');
  container.innerHTML = emptyBlock();
}

export function renderError(container) {
  container.removeAttribute('aria-busy');
  container.innerHTML = errorBlock();
}

export function renderNotice(container, text) {
  container.removeAttribute('aria-busy');
  container.innerHTML = `<div class="state-block state-block--empty" role="listitem">${escapeHtml(text)}</div>`;
}

export function renderResultsHeading(found, total, headingEl, sublineEl) {
  if (!headingEl) return;
  if (!total) { headingEl.textContent = ''; return; }
  headingEl.textContent = found > 0
    ? `${found} of ${total} ${total !== 1 ? 'pharmacies' : 'pharmacy'} ${found !== 1 ? 'have' : 'has'} it`
    : 'No pharmacy had it in stock';
  if (sublineEl) sublineEl.textContent = 'Sorted by best match';
}

function emptyBlock() {
  return '<div class="state-block state-block--empty" role="listitem">' +
    'No pharmacy has reported this product yet. Try a different spelling or a nearby area.</div>';
}

function errorBlock() {
  return '<div class="state-block state-block--error" role="listitem">Some pharmacies did not respond.</div>';
}

// `extra` is a fixed class name from this file, never pharmacy text.
function pill(text, tone, icon = '', extra = '') {
  return `<span class="pill pill--${tone}${extra ? ' ' + extra : ''}">${icon}${escapeHtml(text)}</span>`;
}

function getInitials(name) {
  return String(name || '').trim().split(/\s+/).slice(0, 2)
    .map(w => w[0] || '').join('').toUpperCase() || '?';
}

function failureCard(name, initials, title, detail) {
  return `
    <div class="result-card result-card--failure" role="listitem">
      <div class="card-head">
        <div class="card-row">
          <div class="card-avatar card-avatar--muted" aria-hidden="true">${escapeHtml(initials)}</div>
          <div class="card-name-block">
            <span class="card-name">${escapeHtml(name)}</span>
            <span class="card-meta">${escapeHtml(detail)}</span>
          </div>
        </div>
        <div class="card-pill-row">
          ${pill(title, 'neutral')}
          <button type="button" class="btn-trace-link">Details</button>
        </div>
      </div>
    </div>`;
}

function buildCard(r) {
  const name = r.pharmacy_name || r.pharmacy_id || '';
  const initials = getInitials(name);

  if (r.skipped) {
    return failureCard(name, initials, 'Skipped', 'You declined access to this pharmacy');
  }
  if (r.error) {
    const msg = r.error_type === 'timeout' ? 'No answer in time'
              : r.error_type === 'load'    ? "Couldn't load this pharmacy's agent"
              :                              'No answer';
    return failureCard(name, initials, msg, 'This pharmacy did not respond in time');
  }

  const item = r.items && r.items.length ? r.items[0] : null;
  const hasDistance = typeof r.distance_km === 'number' && isFinite(r.distance_km);
  const age = formatAge(r.last_updated);
  const stock = STOCK[item && STOCK[item.availability] ? item.availability : 'unknown'];
  const nafdac = nafdacPill(r.nafdac_status);
  const price = item ? priceText(item) : null;
  const isOut = !!item && item.availability === 'out';
  const product = item ? productLabel(item) : '';

  const metaParts = [];
  if (hasDistance) metaParts.push(`${r.distance_km.toFixed(1)} km`);
  if (age) metaParts.push(`Updated ${age}`);
  const meta = metaParts.join(' · ');

  const pillRow = [
    pill(stock.label, stock.tone),
    !isOut ? pill(nafdac.label, nafdac.tone, SHIELD_ICON) : '',
    item && item.prescription_only ? '<span class="pill pill--rx">Prescription needed</span>' : '',
    r.demo ? pill('Sample data', 'neutral') : '',
  ].filter(Boolean).join('');

  const detailUrl = `detail.html?pharmacy=${encodeURIComponent(r.pharmacy_id || '')}&medicine=${encodeURIComponent(item ? item.medicine_name : '')}`;

  const reserve = item ? `
    <div class="card-actions">
      <button
        type="button"
        class="btn-reserve"
        ${isOut ? 'disabled' : ''}
        aria-label="Reserve ${escapeHtml(product || item.medicine_name || '')} at ${escapeHtml(name)}"
        data-pharmacy-id="${escapeHtml(r.pharmacy_id)}"
        data-pharmacy-name="${escapeHtml(name)}"
        data-pharmacy-phone="${escapeHtml(r.pharmacy_phone || r.phone || '')}"
        data-pharmacy-whatsapp="${escapeHtml(r.pharmacy_whatsapp || r.whatsapp || '')}"
        data-medicine="${escapeHtml(item.medicine_name)}"
        data-strength="${escapeHtml(item.strength || '')}"
        data-form="${escapeHtml(item.form || '')}"
        data-price="${escapeHtml(item.price_policy === 'hidden' ? '' : (item.price_range || (item.price_ngn != null ? String(item.price_ngn) : '')))}">
        Reserve
      </button>
      <a href="${escapeHtml(detailUrl)}" class="btn-detail" aria-label="Details for ${escapeHtml(name)}">Details</a>
    </div>` : '';

  return `
    <div class="result-card${isOut ? ' result-card--out' : ''}" role="listitem">
      <div class="card-head">
        <div class="card-row">
          <div class="card-avatar" aria-hidden="true">${escapeHtml(initials)}</div>
          <div class="card-name-block">
            <span class="card-name">${escapeHtml(name)}</span>
            ${meta ? `<span class="card-meta">${escapeHtml(meta)}</span>` : ''}
          </div>
          ${price ? `<span class="card-price">${escapeHtml(price)}</span>` : ''}
        </div>
        <div class="card-pill-row">${pillRow}</div>
      </div>
      ${product || reserve ? `
      <div class="card-body">
        ${product ? `<p class="card-product">${escapeHtml(product)}</p>` : ''}
        ${reserve}
      </div>` : ''}
    </div>`;
}

function productLabel(item) {
  return [item.medicine_name, item.strength, item.form]
    .filter(part => part !== null && part !== undefined && String(part).trim() !== '')
    .join(' ');
}

// Returns plain text (not HTML) or null when the item has no price info.
function priceText(item) {
  if (item.price_policy === 'hidden') return 'Price on request';
  if (item.price_range) return formatRange(item.price_range);
  if (item.price_ngn != null && item.price_ngn !== '' && isFinite(Number(item.price_ngn))) {
    return NAIRA + Number(item.price_ngn).toLocaleString('en-NG');
  }
  return null;
}

function formatRange(range) {
  if (Array.isArray(range) && range.length === 2 && range.every(n => isFinite(Number(n)))) {
    return NAIRA + Number(range[0]).toLocaleString('en-NG') + EN_DASH + NAIRA + Number(range[1]).toLocaleString('en-NG');
  }
  const text = String(range);
  const m = text.match(/^\s*(?:₦|NGN|N)?\s*([\d,]+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(?:₦|NGN|N)?\s*([\d,]+(?:\.\d+)?)\s*$/i);
  if (m) {
    const lo = Number(m[1].replace(/,/g, ''));
    const hi = Number(m[2].replace(/,/g, ''));
    if (isFinite(lo) && isFinite(hi)) {
      return NAIRA + lo.toLocaleString('en-NG') + EN_DASH + NAIRA + hi.toLocaleString('en-NG');
    }
  }
  return text;
}

function formatAge(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  const ms = Date.now() - t;
  if (ms < 0) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ── Sort / filter ────────────────────────────────────────────────────────────

export function applySort(results, mode) {
  const copy = [...results];
  copy.sort((a, b) => {
    if (a.skipped && !b.skipped) return 1;
    if (!a.skipped && b.skipped) return -1;
    if (a.error && !b.error) return 1;
    if (!a.error && b.error) return -1;

    if (mode === 'price') {
      const pa = a.items?.[0]?.price_ngn ?? Infinity;
      const pb = b.items?.[0]?.price_ngn ?? Infinity;
      return pa - pb;
    }
    if (mode === 'distance') {
      const da = a.distance_km ?? Infinity;
      const db = b.distance_km ?? Infinity;
      return da - db;
    }
    if (mode === 'freshness') {
      const ta = a.last_updated ? new Date(a.last_updated).getTime() : 0;
      const tb = b.last_updated ? new Date(b.last_updated).getTime() : 0;
      return tb - ta;
    }

    // default: in-stock -> registered -> distance -> price
    const aIn = a.found && a.items?.[0]?.availability !== 'out' ? 0 : 1;
    const bIn = b.found && b.items?.[0]?.availability !== 'out' ? 0 : 1;
    if (aIn !== bIn) return aIn - bIn;

    const aReg = a.nafdac_status === 'registered' ? 0 : 1;
    const bReg = b.nafdac_status === 'registered' ? 0 : 1;
    if (aReg !== bReg) return aReg - bReg;

    const da = a.distance_km ?? Infinity;
    const db = b.distance_km ?? Infinity;
    if (da !== db) return da - db;

    const pa = a.items?.[0]?.price_ngn ?? Infinity;
    const pb = b.items?.[0]?.price_ngn ?? Infinity;
    return pa - pb;
  });
  return copy;
}

export function applyFilter(results, mode) {
  if (mode === 'instock') {
    return results.filter(r => !r.skipped && !r.error && r.found && r.items?.[0]?.availability !== 'out');
  }
  return results;
}

export function renderParsedChips(parsed, container) {
  container.innerHTML = '';
  const fields = [
    { label: 'medicine', key: 'medicine_name' },
    { label: 'strength', key: 'strength' },
    { label: 'form', key: 'form' },
    { label: 'area', key: 'area' },
  ];
  for (const { label, key } of fields) {
    if (parsed[key]) {
      const chip = document.createElement('span');
      chip.className = 'chip' + (key === 'area' ? ' chip--blue' : '');
      chip.innerHTML = `<span class="chip-label">${label}:</span>${escapeHtml(parsed[key])}`;
      container.appendChild(chip);
    }
  }
}
