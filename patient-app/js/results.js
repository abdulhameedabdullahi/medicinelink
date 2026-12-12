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

const NAIRA = '\u20A6';
const EN_DASH = '\u2013';

const STOCK = {
  out: { label: 'Out of stock', tone: 'bad' },
  few: { label: 'Few left', tone: 'warn' },
  plenty: { label: 'In stock', tone: 'ok' },
  unknown: { label: 'Not reported', tone: 'neutral' },
};

const NAFDAC = {
  registered: { label: 'Registration found', tone: 'ok' },
  not_found: { label: 'Not found in register', tone: 'warn' },
  ambiguous: { label: 'Needs review', tone: 'warn' },
  expired: { label: 'Registration expired', tone: 'bad' },
  unchecked: { label: 'Not checked', tone: 'neutral' },
};

const SHIELD_ICON =
  '<svg class="pill-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<path d="M8 1.5l5 2v4c0 3-2.1 5.4-5 7-2.9-1.6-5-4-5-7v-4l5-2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
  '</svg>';

// ── Rendering ────────────────────────────────────────────────────────────────

export function renderResults(results, container, opts = {}) {
  container.removeAttribute('aria-busy');
  container.innerHTML = '';
  const list = results || [];
  const failed = opts.partialError || list.some(r => r.error);
  const shown = list.filter(r => !r.error);

  if (failed) container.insertAdjacentHTML('beforeend', errorBlock());
  if (!shown.length) {
    if (!failed) container.insertAdjacentHTML('beforeend', emptyBlock());
    return;
  }
  for (const r of shown) {
    container.insertAdjacentHTML('beforeend', buildCard(r));
  }
}

export function renderLoading(container) {
  container.setAttribute('aria-busy', 'true');
  const skeleton = `
    <div class="result-card result-card--skeleton" aria-hidden="true">
      <div class="skeleton skeleton--title"></div>
      <div class="skeleton skeleton--line"></div>
      <div class="skeleton skeleton--line skeleton--short"></div>
      <div class="skeleton skeleton--pills"></div>
      <div class="skeleton skeleton--button"></div>
    </div>`;
  container.innerHTML =
    '<div class="visually-hidden" role="listitem">Contacting pharmacies\u2026</div>' + skeleton.repeat(3);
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

function buildCard(r) {
  const name = r.pharmacy_name || r.pharmacy_id || '';

  if (r.skipped) {
    return `
      <div class="result-card result-card--skipped" role="listitem">
        <div class="card-head">
          <div class="card-row"><span class="card-name">${escapeHtml(name)}</span></div>
          <p class="card-address">Skipped \u2014 you declined access to this pharmacy</p>
        </div>
      </div>`;
  }

  const item = r.items && r.items.length ? r.items[0] : null;
  const hasDistance = typeof r.distance_km === 'number' && isFinite(r.distance_km);
  const age = formatAge(r.last_updated);

  const stock = STOCK[item && STOCK[item.availability] ? item.availability : 'unknown'];
  const nafdac = NAFDAC[NAFDAC[r.nafdac_status] ? r.nafdac_status : 'unchecked'];
  const price = item ? priceText(item) : null;

  // Stock and price sit on the card's top panel and the other pills follow in the body,
  // so the pill order in the card stays: stock, price, NAFDAC, prescription, sample.
  const offer = [
    pill(stock.label, stock.tone),
    price ? pill(price, 'neutral', '', 'pill--price') : '',
  ].join('');
  const pills = [
    pill(nafdac.label, nafdac.tone, SHIELD_ICON),
    item && item.prescription_only ? pill('Prescription needed', 'neutral') : '',
    r.demo ? pill('Sample data', 'neutral') : '',
  ].join('');

  const head = `
    <div class="card-head">
      <div class="card-row">
        <span class="card-name">${escapeHtml(name)}</span>
        ${hasDistance ? `<span class="card-distance">${escapeHtml(r.distance_km.toFixed(1))} km</span>` : ''}
      </div>
      ${r.address ? `<p class="card-address">${escapeHtml(r.address)}</p>` : ''}
      <div class="card-offer">${offer}</div>
    </div>`;

  const product = item ? productLabel(item) : '';
  const isOut = !!item && item.availability === 'out';

  const reserve = item ? `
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
    </button>` : '';

  return `
    <div class="result-card${isOut ? ' result-card--out' : ''}" role="listitem">
      ${head}
      <div class="card-body">
        ${product ? `<p class="card-product">${escapeHtml(product)}</p>` : ''}
        <div class="card-pills">${pills}</div>
        ${age ? `<p class="card-updated">Updated ${escapeHtml(age)}</p>` : ''}
        ${reserve}
      </div>
    </div>`;
}

function productLabel(item) {
  return [item.medicine_name, item.strength, item.form]
    .filter(part => part !== null && part !== undefined && String(part).trim() !== '')
    .join(' ');
}

// Returns plain text (not HTML) or null when the item has no price info.
function priceText(item) {
  if (item.price_policy === 'hidden') return 'Ask pharmacy';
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
  const m = text.match(/^\s*(?:\u20A6|NGN|N)?\s*([\d,]+(?:\.\d+)?)\s*(?:-|\u2013|\u2014|to)\s*(?:\u20A6|NGN|N)?\s*([\d,]+(?:\.\d+)?)\s*$/i);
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

// ── Sort / filter (unchanged) ────────────────────────────────────────────────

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
      chip.className = 'chip';
      chip.innerHTML = `<span class="chip-label">${label}:</span>${escapeHtml(parsed[key])}`;
      container.appendChild(chip);
    }
  }
}
