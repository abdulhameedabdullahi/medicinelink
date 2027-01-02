import { registerStatusLabel } from '../brand/register-wording.js';
import { labelText } from '../brand/demo-label.js';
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

// Availability first: the answer to "who has it?"
export const STOCK = {
  plenty:  { label: 'Has it',     tone: 'ok',      rank: 0 },
  few:     { label: 'Few left',   tone: 'warn',    rank: 1 },
  out:     { label: 'Not today',  tone: 'neutral', rank: 2 },
  unknown: { label: 'Not listed', tone: 'neutral', rank: 3 },
};

const NAFDAC_TONE = { registered: 'ok', not_found: 'bad', ambiguous: 'warn', expired: 'warn' };

// The register this network reads: data/register-meta.json, written by
// scripts/import-register.mjs. Until it loads, statuses read as the sample register.
let registerMeta = { sample: true, snapshot_date: null };
export function setRegisterMeta(meta) { if (meta) registerMeta = meta; }

function nafdacPill(status) {
  const known = Object.hasOwn(NAFDAC_TONE, status);
  return { label: known ? registerStatusLabel(registerMeta, status) : 'Register not checked', tone: known ? NAFDAC_TONE[status] : 'neutral' };
}

const SHIELD_ICON =
  '<svg class="pill-icon" width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<path d="M8 1.5l5 2v4c0 3-2.1 5.4-5 7-2.9-1.6-5-4-5-7v-4l5-2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>' +
  '</svg>';

// ── Rendering ────────────────────────────────────────────────────────────────

/** rows: flat result rows, already checked against the pharmacies' files (verify.js). */
export function renderResults(rows, container, opts = {}) {
  container.removeAttribute('aria-busy');
  container.innerHTML = '';
  const list = rows || [];
  if (opts.partialError) container.insertAdjacentHTML('beforeend', errorBlock());
  if (!list.length) {
    if (!opts.partialError) container.insertAdjacentHTML('beforeend', emptyBlock());
    return;
  }
  list.forEach((r, i) => container.insertAdjacentHTML('beforeend', buildCard(r, i)));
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
    '<div class="visually-hidden" role="listitem">Asking pharmacies…</div>' + skeleton.repeat(3);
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
    : 'No pharmacy has it today';
  if (sublineEl) sublineEl.textContent = `Asked ${emptyContext.count} ${emptyContext.count === 1 ? 'pharmacy' : 'pharmacies'}${emptyContext.placeName ? ` in ${emptyContext.placeName}` : ''}. Who has it first, then nearest, then cheapest.`;
}

let emptyContext = { count: 5, placeName: '' };
/** How many pharmacies were asked, and where, for the empty state and the "Asked" line. */
export function setSearchContext(ctx) { emptyContext = { ...emptyContext, ...ctx }; }

function emptyBlock() {
  const n = emptyContext.count;
  return '<div class="state-block state-block--empty" role="listitem">' +
    `<p class="state-h">None of the ${n} ${n === 1 ? 'pharmacy' : 'pharmacies'} near you has it today. Try another area.</p>` +
    '<p class="state-sub">Or check the spelling, or try the strength on its own, for example "Amlodipine 5 mg".</p>' +
    '<button type="button" class="btn btn--primary btn--sm" data-open-area>Choose another area</button></div>';
}

const telHref = (n) => `tel:${String(n || '').replace(/[^\d+]/g, '')}`;
const waHref = (n) => `https://wa.me/${String(n || '').replace(/\D/g, '')}`;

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

function productLabel(r) {
  return [r.medicine_name, r.strength, r.form]
    .filter(part => part !== null && part !== undefined && String(part).trim() !== '')
    .join(' ');
}

export function priceText(r) {
  if (r.price_policy === 'hidden') return 'Price on request';
  if (r.price_range) return r.price_range;
  if (r.price_ngn != null && r.price_ngn !== '' && isFinite(Number(r.price_ngn))) {
    return NAIRA + Number(r.price_ngn).toLocaleString('en-NG');
  }
  return null;
}

/** "2 hours ago" etc. Null when there is no usable time. */
export function formatAge(iso, now = Date.now()) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  const ms = now - t;
  if (ms < 60_000) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs !== 1 ? 's' : ''} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days !== 1 ? 's' : ''} ago`;
}

export function buildCard(r, index = 0) {
  const name = r.pharmacy_name || '';
  const stockKey = STOCK[r.availability] ? r.availability : 'unknown';
  const stock = STOCK[stockKey];
  const canHold = stockKey === 'plenty' || stockKey === 'few';
  const age = formatAge(r.last_updated);
  const price = priceText(r);
  const product = productLabel(r);
  const hasDistance = typeof r.distance_km === 'number' && isFinite(r.distance_km);
  const nafdac = r.nafdac_number ? nafdacPill(r.nafdac_status) : null;

  const pills = [
    nafdac ? pill(nafdac.label, nafdac.tone, SHIELD_ICON) : '',
    r.prescription_only ? '<span class="pill pill--rx">Prescription needed</span>' : '',
    r.demo !== false ? pill('Sample data', 'neutral') : '',
    r.flagged ? pill('Reply had instructions — ignored', 'warn') : '',
    r.other_strength ? pill(`Has ${r.other_strength} instead: ask a pharmacist before changing strength`, 'neutral') : '',
  ].filter(Boolean).join('');

  // The Details link and the safety row use the pharmacy's address from our own peer list;
  // anything but an http(s) address is dropped.
  const base = /^https?:\/\//i.test(String(r.pharmacy_base || '')) ? r.pharmacy_base : '';
  return `
    <div class="result-card${canHold ? '' : ' result-card--out'}" role="listitem" data-availability="${stockKey}">
      <div class="card-head">
        <div class="card-row">
          <div class="card-avatar" aria-hidden="true">${escapeHtml(getInitials(name))}</div>
          <div class="card-name-block">
            <span class="card-name">${escapeHtml(name)}</span>
            <span class="card-meta">${hasDistance ? (r.distance_km < 0.1 ? 'In your area (approx.)' : `${escapeHtml(r.distance_km.toFixed(1))} km away (approx.)`) : 'Distance not known'}</span>
          </div>
          <span class="stock-badge stock-badge--${stock.tone}">${escapeHtml(stock.label)}</span>
        </div>
        ${product ? `<p class="card-product">${escapeHtml(product)}${price ? ` · <b class="card-price-inline">${escapeHtml(price)}</b>` : ''}</p>` : ''}
        <p class="card-fresh">${age ? `Stock updated ${escapeHtml(age)} by the pharmacy` : 'Stock update time not given by the pharmacy'}</p>
        ${pills ? `<div class="card-pill-row">${pills}</div>` : ''}
      </div>
      <div class="card-body">
        <div class="card-actions">
          <button type="button" class="btn-hold" data-index="${index}" ${canHold ? '' : 'disabled'}
            aria-label="${canHold ? 'Ask to hold' : 'Not available today'}: ${escapeHtml(product)} at ${escapeHtml(name)}">${canHold ? 'Ask to hold' : 'Not available today'}</button>
        </div>
        <div class="card-secondary">
          ${r.pharmacy_phone ? `<a class="card-link" href="${escapeHtml(telHref(r.pharmacy_phone))}" aria-label="Call ${escapeHtml(name)}">Call</a>` : ''}
          ${r.pharmacy_whatsapp ? `<a class="card-link" href="${escapeHtml(waHref(r.pharmacy_whatsapp))}" target="_blank" rel="noopener" aria-label="WhatsApp ${escapeHtml(name)}">WhatsApp</a>` : ''}
          ${base ? `<a class="card-link" href="${escapeHtml(base)}" target="_blank" rel="noopener" aria-label="Details about ${escapeHtml(labelText(name))}">Details</a>` : ''}
        </div>
        ${r.pharmacy_phone ? '<p class="card-demo-note">Sample numbers: they do not ring anyone.</p>' : ''}
        ${base ? `<div class="card-safety" data-safety-url="${escapeHtml(`${base}pharmacy`)}">
          <p class="card-safety-line"><span class="card-safety-label">Site safety check</span> <span class="card-safety-result" aria-live="polite">Not checked yet</span></p>
          <div class="card-safety-actions">
            <button type="button" class="card-safety-btn">Check this pharmacy's site</button>
            <button type="button" class="card-safety-agent" hidden>Ask Agent Customs' assistant</button>
          </div>
          <p class="card-safety-agent-reply" hidden></p>
        </div>` : ''}
      </div>
    </div>`;
}

// ── Sort / filter ────────────────────────────────────────────────────────────

/** Availability first, then distance, then price. */
export function applySort(rows) {
  return [...rows].sort((a, b) => {
    const ra = (STOCK[a.availability] || STOCK.unknown).rank;
    const rb = (STOCK[b.availability] || STOCK.unknown).rank;
    if (ra !== rb) return ra - rb;
    const da = a.distance_km ?? Infinity;
    const db = b.distance_km ?? Infinity;
    if (da !== db) return da - db;
    return (a.price_ngn ?? Infinity) - (b.price_ngn ?? Infinity);
  });
}

export function renderParsedChips(parsed, container) {
  container.innerHTML = '';
  if (parsed.medicine_name) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `<span class="chip-label">you searched:</span>${escapeHtml(parsed.medicine_name)}`;
    container.appendChild(chip);
  }
}
