// The pharmacist dashboard: Requests · Update stock · My listing, behind this pharmacy's
// PIN. The PIN stays in this page's memory and goes only to the MedicineLink worker, which
// checks it for every list, answer and publish. Every value from a request or a file is
// placed with textContent, never as HTML.

import { startRequests } from './requests.js';
import { csvToItems, rowsToItems, itemsToCsv } from './upload.js';
import { readXlsx } from './xlsx.js';
import { loadStock, loadProfile } from './stock-actions.js';
import { ageText, priceText, AVAILABILITY } from './chat-core.js';

const $ = (id) => document.getElementById(id);
const BASE = new URL('../', import.meta.url);
let pin = '';
let profile = null;
let config = null;
let current = null; // the live stock list
let checked = null; // { items, errors, warnings } from the last file

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c !== null && c !== undefined) n.append(c);
  return n;
}

async function api(path, init = {}) {
  const res = await fetch(`${config.holds_api}${path}`, {
    ...init, credentials: 'omit', cache: 'no-store',
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), 'X-ML-Pin': pin },
  });
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

// ── Tabs (WAI-ARIA tabs: arrows move, Enter/Space or click selects) ─────────
const TABS = ['requests', 'stock', 'listing'];
function selectTab(name, focus = false) {
  for (const t of TABS) {
    const tab = $(`tab-${t}`); const panel = $(`panel-${t}`);
    const on = t === name;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    panel.hidden = !on;
    if (on && focus) tab.focus();
  }
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
}
function initTabs() {
  TABS.forEach((t, i) => {
    const tab = $(`tab-${t}`);
    tab.addEventListener('click', () => selectTab(t));
    tab.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (d) { e.preventDefault(); selectTab(TABS[(i + d + TABS.length) % TABS.length], true); }
      if (e.key === 'Home') { e.preventDefault(); selectTab(TABS[0], true); }
      if (e.key === 'End') { e.preventDefault(); selectTab(TABS[TABS.length - 1], true); }
    });
  });
  const fromHash = location.hash.replace('#', '');
  selectTab(TABS.includes(fromHash) ? fromHash : 'requests');
}

// ── PIN ─────────────────────────────────────────────────────────────────────
async function open(e) {
  e?.preventDefault();
  pin = $('pin-input').value.trim();
  $('pin-error').hidden = true;
  const r = await startRequests({
    api: config.holds_api, pharmacyId: profile.id, pharmacyName: profile.name, getPin: () => pin,
    onCount: (n) => {
      $('pending-count').textContent = String(n);
      $('pending-count').setAttribute('aria-label', `${n} waiting`);
      document.title = `${n ? `(${n}) ` : ''}Pharmacist dashboard — ${profile.name}`;
    },
  });
  if (!r.ok) {
    $('pin-error').textContent = r.status === 401 ? 'That PIN is not right. Try again.' : r.message;
    $('pin-error').hidden = false;
    return;
  }
  $('pin-form').hidden = true;
  $('dash').hidden = false;
  initTabs();
  showCurrent();
  fillListing();
}

// ── Update stock ────────────────────────────────────────────────────────────
function privacy() {
  const v = (name) => document.querySelector(`input[name="${name}"]:checked`)?.value;
  return { show_price: v('show_price') || 'exact', show_quantity: v('show_quantity') === 'true', listing: current?.privacy?.listing || profile.privacy?.listing || 'full' };
}
function setPrivacy(p) {
  const set = (name, value) => { const r = document.querySelector(`input[name="${name}"][value="${value}"]`); if (r) r.checked = true; };
  set('show_price', p?.show_price || 'exact');
  set('show_quantity', String(p?.show_quantity === true));
}

async function showCurrent() {
  current = await loadStock(BASE);
  const age = ageText(current.last_updated);
  $('stock-current').textContent = `Live now: ${current.items.length} medicines, ${current.source === 'published' ? `published ${age}` : 'the original demo list'}.`;
  $('btn-reset-stock').hidden = current.source !== 'published';
  setPrivacy(current.privacy || profile.privacy);
}

function previewCard(item) {
  const tone = item.availability === 'plenty' ? 'ok' : item.availability === 'few' ? 'warn' : 'neutral';
  return el('div', { class: 'chat-card' },
    el('div', { class: 'chat-card-top' }, el('p', { class: 'chat-card-name', text: `${item.medicine_name}${item.brand ? ` (${item.brand})` : ''}` }),
      el('span', { class: `stock-badge stock-badge--${tone}`, text: AVAILABILITY[item.availability] })),
    el('p', { class: 'chat-card-meta', text: [item.strength, item.form, item.quantity !== undefined ? `${item.quantity} packs` : null].filter(Boolean).join(' · ') }),
    el('p', { class: 'chat-card-price', text: priceText(item) }));
}

function renderCheck() {
  const { items, errors, warnings } = checked;
  $('check-result').hidden = false;
  $('stock-empty').hidden = true;
  $('check-title').textContent = errors.length
    ? `${items.length} medicines ready, ${errors.length} row${errors.length === 1 ? '' : 's'} to fix`
    : `${items.length} medicines ready to publish`;
  $('check-errors').replaceChildren(
    ...errors.slice(0, 30).map((e) => el('li', { class: 'dash-err', text: `Row ${e.row}: ${e.message}` })),
    ...warnings.slice(0, 10).map((w) => el('li', { class: 'dash-warn', text: `Row ${w.row}: ${w.message}` })),
  );
  if (errors.length > 30) $('check-errors').append(el('li', { class: 'dash-err', text: `…and ${errors.length - 30} more.` }));
  $('stock-preview').replaceChildren(...items.slice(0, 6).map(previewCard), ...(items.length > 6 ? [el('p', { class: 'rq-note', text: `and ${items.length - 6} more` })] : []));
  $('btn-publish').disabled = !items.length || errors.length > 0;
  $('publish-status').textContent = errors.length ? 'Fix the rows above, then upload the file again.' : '';
}

let lastFile = null;
async function readFile(file) {
  lastFile = file;
  $('publish-status').textContent = '';
  if (file.size > 1024 * 1024) { checked = { items: [], errors: [{ row: 1, message: 'That file is too big for a stock list (over 1 MB).' }], warnings: [] }; renderCheck(); return; }
  try {
    if (/\.xlsx$/i.test(file.name)) checked = rowsToItems(await readXlsx(new Uint8Array(await file.arrayBuffer())), privacy());
    else checked = csvToItems(await file.text(), privacy());
  } catch (err) {
    checked = { items: [], errors: [{ row: 1, message: err.message || 'Could not read that file.' }], warnings: [] };
  }
  renderCheck();
}

function initStock() {
  const drop = $('drop-zone');
  $('stock-file').addEventListener('change', (e) => { if (e.target.files[0]) readFile(e.target.files[0]); });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('is-over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('is-over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('is-over'); if (e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); });
  // A new privacy choice re-checks the file, so the preview shows what patients will see.
  document.querySelectorAll('input[name="show_price"], input[name="show_quantity"]').forEach((r) => r.addEventListener('change', () => { if (lastFile) readFile(lastFile); }));
  $('btn-publish').addEventListener('click', async () => {
    if (!checked?.items.length) return;
    $('btn-publish').disabled = true;
    $('publish-status').textContent = 'Publishing…';
    const { res, data } = await api(`/pharmacies/${encodeURIComponent(profile.id)}/stock`, { method: 'PUT', body: JSON.stringify({ privacy: privacy(), items: checked.items }) });
    if (!res.ok) { $('publish-status').textContent = data.message || `Could not publish (${res.status}).`; $('btn-publish').disabled = false; return; }
    $('publish-status').textContent = `Published. Last updated: just now. Patients and your assistant now see ${checked.items.length} medicines.`;
    await showCurrent();
  });
  $('btn-reset-stock').addEventListener('click', async () => {
    const { res, data } = await api(`/pharmacies/${encodeURIComponent(profile.id)}/stock`, { method: 'DELETE' });
    $('publish-status').textContent = res.ok ? 'Back to the original demo stock.' : (data.message || 'Could not reset.');
    $('check-result').hidden = false;
    await showCurrent();
  });
  $('btn-download-current').addEventListener('click', async () => {
    const live = current || await loadStock(BASE);
    const a = el('a', { href: URL.createObjectURL(new Blob([itemsToCsv(live.items)], { type: 'text/csv' })), download: `${profile.id}-stock.csv` });
    document.body.append(a); a.click(); a.remove();
  });
}

// ── My listing ──────────────────────────────────────────────────────────────
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (hex) => 1.05 / (luminance(hex) + 0.05);

function listingValues() {
  const all = $('l-24h').checked;
  return {
    open_24h: all,
    hours: all ? { 'mon-sat': '24 hours', sun: '24 hours' } : { 'mon-sat': $('l-week').value.trim().replace(/-/g, '–'), sun: $('l-sun').value.trim().toLowerCase() === 'closed' ? 'closed' : $('l-sun').value.trim().replace(/-/g, '–') },
    phone: $('l-phone').value.trim(),
    whatsapp: $('l-wa').value.trim(),
    accent: $('l-accent').value.toUpperCase(),
  };
}

function renderListingPreview() {
  const v = listingValues();
  const ratio = contrast(v.accent);
  $('l-contrast').textContent = ratio >= 4.5 ? `Contrast ${ratio.toFixed(1)}:1 with white text: fine.` : `Contrast ${ratio.toFixed(1)}:1: too light for white text. Choose a darker colour.`;
  $('l-week').disabled = $('l-sun').disabled = v.open_24h;
  const hours = v.open_24h ? 'Open 24 hours, every day' : `Mon–Sat ${v.hours['mon-sat']} · Sun ${v.hours.sun}`;
  $('listing-preview').replaceChildren(el('div', { class: 'dash-mini', style: `--mini-accent:${ratio >= 4.5 ? v.accent : '#177A3E'}` },
    el('p', { class: 'dash-mini-name', text: profile.name }),
    el('p', { class: 'rq-note', text: profile.address }),
    el('p', { class: 'rq-note', text: hours }),
    el('span', { class: 'dash-mini-btn', text: 'Call' }), ' ', el('span', { class: 'dash-mini-btn', text: 'WhatsApp' }),
    el('p', { class: 'rq-note', text: `${v.phone} · Sample data` })));
}

async function fillListing() {
  const p = await loadProfile(BASE);
  $('l-24h').checked = p.open_24h === true || p.hours?.['mon-sat'] === '24 hours';
  $('l-week').value = p.hours?.['mon-sat'] === '24 hours' ? '' : p.hours?.['mon-sat'] || '';
  $('l-sun').value = p.hours?.sun === '24 hours' ? '' : p.hours?.sun || '';
  $('l-phone').value = p.phone || '';
  $('l-wa').value = p.whatsapp || '';
  $('l-accent').value = /^#[0-9a-f]{6}$/i.test(p.accent || '') ? p.accent : '#177A3E';
  renderListingPreview();
}

function initListing() {
  $('listing-form').addEventListener('input', renderListingPreview);
  $('listing-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('listing-error').hidden = true;
    const v = listingValues();
    const { res, data } = await api(`/pharmacies/${encodeURIComponent(profile.id)}/listing`, { method: 'PUT', body: JSON.stringify(v) });
    if (!res.ok) { $('listing-error').textContent = data.message || `Could not save (${res.status}).`; $('listing-error').hidden = false; return; }
    $('listing-status').textContent = 'Saved. Your public page shows it now.';
  });
}

// ── Start ───────────────────────────────────────────────────────────────────
async function init() {
  [profile, config] = await Promise.all(['profile.json', 'config.json'].map((f) => fetch(new URL(f, BASE), { cache: 'no-store' }).then((r) => r.json())));
  $('pin-form').addEventListener('submit', open);
  initStock();
  initListing();
  // The demo pharmacies publish a demo PIN for judges. A real pharmacy's profile has no
  // demo_pin, and its PIN is only in the worker's secrets.
  if (profile.demo === true && profile.demo_pin) {
    $('pin-input').value = profile.demo_pin;
    $('pin-note').hidden = false;
    open();
  }
}
init().catch((err) => {
  $('pin-error').textContent = `Could not load this pharmacy's settings: ${err.message}`;
  $('pin-error').hidden = false;
});
