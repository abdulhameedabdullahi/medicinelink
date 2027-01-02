#!/usr/bin/env node
/**
 * Pharmacy Kit build script: the 20 demo pharmacies, as four hosting sites (one per place).
 *
 *   node pharmacy-kit/build.js               build every place into pharmacy-kit/hosts/<place>/
 *   node pharmacy-kit/build.js kano          build one place
 *   node pharmacy-kit/build.js --out <dir>   write <dir>/<place>/ instead (CI compares it)
 *   node pharmacy-kit/build.js --places <dir> --out <dir>   build from another directory (tests)
 *
 * Input:  pharmacy-kit/places/places.json and places/<place>/<slug>/{profile.json, stock.csv}
 *         (written by scripts/generate-demo-pharmacies.mjs)
 * Output: hosts/<place>/                 one Netlify site, e.g. ml-pharmacies-kano.pages.dev
 *           index.html                   the place's list of pharmacies (sample data)
 *           runtime/ brand/ data/        shared by its five pharmacies (rewritten, see _redirects)
 *           <slug>/                      one pharmacy at its own base path, with its own
 *                                        agent-manifest.json, network, stock and profile
 *           _redirects _headers netlify.toml 404.html   (_headers: Cloudflare Pages)
 *         redirects/<legacy-id>/         the old ml-pharmacy-1/2/3 sites: 301 to the new address
 *         router/src/pharmacies.gen.js   which pharmacy lives on which origin (holds, stock, PINs)
 *         patient-app/data/places.json   places, areas and pharmacies for the place picker
 */

import { headersFromNetlify } from '../scripts/headers-file.mjs';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, statSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCsv } from './validate.js';
import { copyRuntime, SOURCE as RUNTIME_SOURCE } from '../scripts/runtime-copy.mjs';
import { writeXlsx } from './template/js/xlsx.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dir, '..');
const TEMPLATE_DIR = join(__dir, 'template');
const PLACES_DIR = join(__dir, 'places');
let placesDir = PLACES_DIR; // --places <dir> (tests build from a copy)
const HOSTS_DIR = join(__dir, 'hosts');
const BRAND_SOURCE = join(ROOT, 'shared', 'brand');
const PATIENT_ORIGINS = ['https://medicinelink.pages.dev', 'http://localhost:8000', 'http://127.0.0.1:8000'];
const WORKER = 'https://ml-router.medicinelink.workers.dev';

// Files and folders of the template that are shared by a host's pharmacies instead.
const SHARED = ['runtime', 'brand', 'data'];

function privacyDefaults(privacy) {
  return { show_quantity: false, show_price: 'exact', listing: 'full', ...privacy };
}

function formatN(n) {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function priceBand(priceNgn) {
  const n = Number(priceNgn);
  if (!n || n <= 0) return null;
  if (n < 1000) return 'Under ₦1,000';
  const lower = Math.floor(n / 1000) * 1000;
  return `₦${formatN(lower)}–${formatN(lower + 1000)}`;
}

export function quantityBand(qty) {
  const n = Number(qty);
  if (n <= 0) return 'out';
  if (n <= 10) return 'few';
  return 'plenty';
}

function parseCsvLine(line) {
  const result = [];
  let cur = '', inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQuote && line[i + 1] === '"') { cur += '"'; i++; } else inQuote = !inQuote; continue; }
    if (ch === ',' && !inQuote) { result.push(cur); cur = ''; continue; }
    cur += ch;
  }
  result.push(cur);
  return result;
}

export function csvToStockJson(csvPath, pharmacyId, privacy, now = new Date()) {
  const raw = readFileSync(csvPath, 'utf-8');
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(Boolean);
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const priv = privacyDefaults(privacy);

  const col = (vals, name) => vals[headers.indexOf(name)]?.trim() ?? '';

  const items = lines.slice(1).map(line => {
    const vals = parseCsvLine(line);
    const qty = Number(col(vals, 'quantity'));
    const rx = col(vals, 'prescription_only').toLowerCase();
    const rawPrice = Number(col(vals, 'price_ngn'));

    const item = {
      medicine_name: col(vals, 'medicine_name'),
      brand: col(vals, 'brand') || undefined,
      strength: col(vals, 'strength'),
      form: col(vals, 'form').toLowerCase(),
      pack_size: col(vals, 'pack_size') || undefined,
      price_ngn: rawPrice || undefined,
      availability: quantityBand(qty),
      prescription_only: ['yes', 'true', '1'].includes(rx),
      nafdac_number: col(vals, 'nafdac_number') || undefined,
      expiry_date: col(vals, 'expiry_date') || undefined,
    };
    if (priv.show_quantity === true && Number.isFinite(qty)) item.quantity = qty;

    if (priv.show_price === 'hidden') {
      delete item.price_ngn;
      item.price_policy = 'hidden';
    } else if (priv.show_price === 'range') {
      const band = priceBand(rawPrice);
      delete item.price_ngn;
      if (band) item.price_range = band;
      item.price_policy = 'range';
    }

    return item;
  }).filter(item => item.medicine_name);

  return {
    pharmacy_id: pharmacyId,
    last_updated: now.toISOString(),
    privacy: priv,
    items,
  };
}

function copyDir(src, dest, skip = () => false) {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    if (skip(entry)) continue;
    const srcPath = join(src, entry);
    const destPath = join(dest, entry);
    if (statSync(srcPath).isDirectory()) copyDir(srcPath, destPath);
    else copyFileSync(srcPath, destPath);
  }
}

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const HEX6 = /^#[0-9a-f]{6}$/i;

export function relativeLuminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrastWithWhite = (hex) => 1.05 / (relativeLuminance(hex) + 0.05);

/**
 * Brand colour block. Sets --ph-accent and --color-accent from profile.accent. Checks
 * contrast with white at ≥4.5:1 and falls back to #177A3E with a warning if it fails.
 */
function brandOverride(profile) {
  let hex = String(profile.accent || profile.brand_color || '');
  if (!HEX6.test(hex)) return null;
  const ratio = contrastWithWhite(hex);
  if (ratio < 4.5) {
    console.warn(`[build] ${profile.name}: accent ${hex} contrast ${ratio.toFixed(2)}:1 < 4.5 — falling back to #177A3E`);
    hex = '#177A3E';
  }
  return `<style>:root { --ph-accent: ${hex.toUpperCase()}; --color-accent: ${hex.toUpperCase()}; --ml-accent: ${hex.toUpperCase()}; }</style>`;
}

function injectProfile(htmlPath, profile, stockSummary) {
  let html = readFileSync(htmlPath, 'utf-8');
  const brand = brandOverride(profile);
  html = html.replace(/^([ \t]*)\{\{BRAND_OVERRIDE\}\}[ \t]*(\r?\n|$)/m,
    (_m, indent, nl) => (brand === null ? '' : indent + brand + nl));
  html = html.replace(/^([ \t]*)\{\{ACCENT_OVERRIDE\}\}[ \t]*(\r?\n|$)/m, '');
  const e = escapeHtml;
  // Pages show every demo pharmacy's name with its label: quiet markup in visible text
  // ({{PHARMACY_NAME_HTML}}), plain text in titles and attributes ({{PHARMACY_NAME}}).
  // Prompts and data (JSON, HOCON) keep the plain name.
  const label = profile.demo ? (profile.demo_label || '(demo)') : '';
  html = html
    .replace(/\{\{PHARMACY_NAME_HTML\}\}/g, () => (label ? `${e(profile.name)} <span class="ml-demo-tag">${e(label)}</span>` : e(profile.name)))
    .replace(/\{\{PHARMACY_NAME\}\}/g, () => e(label ? `${profile.name} ${label}` : profile.name))
    .replace(/\{\{PHARMACY_ADDRESS\}\}/g, () => e(profile.address))
    .replace(/\{\{PHARMACY_PHONE\}\}/g, () => e(profile.phone || ''))
    .replace(/\{\{PHARMACY_WHATSAPP\}\}/g, () => e(profile.whatsapp || ''))
    .replace(/\{\{PHARMACY_HOURS_MON_SAT\}\}/g, () => e(profile.hours?.['mon-sat'] || ''))
    .replace(/\{\{PHARMACY_HOURS_SUN\}\}/g, () => e(profile.hours?.sun || ''))
    .replace(/\{\{PHARMACY_ID\}\}/g, () => e(profile.id))
    .replace(/\{\{PHARMACY_AREA\}\}/g, () => e(profile.area || ''))
    .replace(/\{\{PLACE_NAME\}\}/g, () => e(profile.place_name || ''))
    .replace(/\{\{PHARMACY_LAT\}\}/g, () => e(profile.lat ?? ''))
    .replace(/\{\{PHARMACY_LNG\}\}/g, () => e(profile.lng ?? ''))
    .replace(/\{\{STOCK_ITEM_COUNT\}\}/g, () => String(stockSummary.itemCount));
  writeFileSync(htmlPath, html, 'utf-8');
}

/** Replace the name and place in a JSON file, JSON-escaped, and prove the result parses. */
function renderJsonFile(path, profile) {
  const esc = (v) => JSON.stringify(String(v ?? '')).slice(1, -1);
  const text = readFileSync(path, 'utf-8')
    .replace(/\{\{PHARMACY_NAME\}\}/g, () => esc(profile.name))
    .replace(/\{\{PLACE_NAME\}\}/g, () => esc(profile.place_name));
  JSON.parse(text);
  writeFileSync(path, text, 'utf-8');
}

/** Same replacement for the HOCON source, with the values escaped as inside a JSON string. */
function renderTextFile(path, profile) {
  if (!existsSync(path)) return;
  const esc = (v) => JSON.stringify(String(v ?? '')).slice(1, -1);
  writeFileSync(path, readFileSync(path, 'utf-8')
    .replace(/\{\{PHARMACY_NAME\}\}/g, () => esc(profile.name))
    .replace(/\{\{PLACE_NAME\}\}/g, () => esc(profile.place_name)), 'utf-8');
}

/** Refuse to clear or write anywhere that overlaps a source folder. */
function assertSafeOutput(outDir) {
  const inside = (child, parent) => {
    const r = relative(parent, child);
    return r === '' || (!r.startsWith('..') && !isAbsolute(r));
  };
  for (const p of [RUNTIME_SOURCE, BRAND_SOURCE, TEMPLATE_DIR, PLACES_DIR, placesDir]) {
    if (inside(outDir, p) || inside(p, outDir)) {
      throw new Error(`Refusing to use output dir that overlaps a source folder: ${outDir}`);
    }
  }
}

// ── The register's medicine names (spelling help in get_stock) ──────────────
function medicineNames() {
  const reg = JSON.parse(readFileSync(join(ROOT, 'checker', 'data', 'register.json'), 'utf8'));
  const names = new Set();
  for (const p of reg.products) {
    if (p.category !== 'Drugs') continue;
    for (const part of String(p.active_ingredient || '').split(/,(?![^()]*\))/)) {
      const n = part.replace(/\([^)]*\)/g, '').trim().replace(/\s+/g, ' ');
      if (n.length >= 4 && n.length <= 40 && /^[A-Za-z][A-Za-z -]+$/.test(n)) names.add(n.replace(/\b\w/g, (c) => c.toUpperCase()));
    }
  }
  return {
    note: `Generic medicine names from the NAFDAC register snapshot of ${reg.snapshot_date}, for spelling help only. Not a stock list.`,
    names: [...names].sort(),
  };
}

// ── Stock list templates ────────────────────────────────────────────────────
export const TEMPLATE_HEAD = ['medicine_name', 'brand', 'strength', 'form', 'pack_size', 'price_ngn', 'quantity', 'nafdac_number', 'prescription_only', 'expiry_date'];
const TEMPLATE_EXAMPLE = ['Amlodipine', '', '5 mg', 'tablet', '30 tablets', 1500, 40, 'A11-100718', 'yes', '2027-10-31'];

function writeTemplates(dir) {
  mkdirSync(join(dir, 'templates'), { recursive: true });
  writeFileSync(join(dir, 'templates', 'stock-template.csv'), `${TEMPLATE_HEAD.join(',')}\n${TEMPLATE_EXAMPLE.join(',')}\n`);
  writeFileSync(join(dir, 'templates', 'stock-template.xlsx'), writeXlsx([TEMPLATE_HEAD, TEMPLATE_EXAMPLE]));
}

// ── One pharmacy at <host>/<slug>/ ──────────────────────────────────────────
function buildPharmacy(siteDir, outDir, now) {
  const profilePath = join(siteDir, 'profile.json');
  const csvPath = join(siteDir, 'stock.csv');
  const { ok, errors } = validateCsv(csvPath);
  if (!ok) {
    console.error(`✗ ${siteDir}: stock.csv invalid`);
    errors.forEach(e => console.error('  ', e));
    return null;
  }
  const profile = JSON.parse(readFileSync(profilePath, 'utf-8'));
  const stockData = csvToStockJson(csvPath, profile.id, profile.privacy || {}, now);

  copyDir(TEMPLATE_DIR, outDir, (entry) => SHARED.includes(entry));
  writeFileSync(join(outDir, 'stock.json'), JSON.stringify(stockData, null, 2), 'utf-8');
  for (const f of [
    'agent-manifest.json', 'pharmacy.network.json', 'agent-mcp.json',
    '.well-known/nsdeploy.json', '.well-known/nsdeploy-agent.json', 'bridge/agent-manifest.json',
  ]) {
    const p = join(outDir, f);
    if (existsSync(p)) renderJsonFile(p, profile);
  }
  renderTextFile(join(outDir, 'pharmacy.hocon'), profile);
  for (const page of readdirSync(outDir).filter(f => f.endsWith('.html'))) {
    injectProfile(join(outDir, page), profile, { itemCount: stockData.items.length });
  }
  writeFileSync(join(outDir, 'profile.json'), JSON.stringify(profile, null, 2), 'utf-8');
  writeTemplates(outDir);
  return { profile, items: stockData.items.length };
}

// ── The host: index, headers, rewrites ──────────────────────────────────────
function hostIndex(place, built) {
  const rows = built.map(({ profile, items }) => `
      <li class="host-card">
        <a href="${escapeHtml(profile.id)}/" class="host-link">
          <span class="host-dot" style="background:${escapeHtml(profile.accent)}" aria-hidden="true"></span>
          <span class="host-name">${escapeHtml(profile.name)} <span class="ml-demo-tag">${escapeHtml(profile.demo_label || '(demo)')}</span></span>
          <span class="host-meta">${escapeHtml(profile.area)} · ${items} medicines listed${profile.open_24h ? ' · Open 24 hours' : ''}</span>
        </a>
      </li>`).join('');
  return `<!doctype html>
<html lang="en" data-theme="care">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Demo pharmacies in ${escapeHtml(place.name)} — MedicineLink</title>
  <meta name="description" content="Five sample pharmacies in ${escapeHtml(place.name)}, each with its own agentic site. Sample data.">
  <link rel="icon" href="brand/logo/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="brand/fonts/fonts.css">
  <link rel="stylesheet" href="brand/tokens.css">
  <link rel="stylesheet" href="brand/care.css">
  <link rel="stylesheet" href="brand/components.css">
  <style>
    body { margin: 0; }
    .host { max-width: 720px; margin: 0 auto; padding: 32px 20px 48px; }
    .host h1 { font: 700 28px/1.2 var(--ml-font-display, 'Plus Jakarta Sans', system-ui, sans-serif); margin: 0 0 8px; }
    .host p { color: var(--ml-ink-2, #46584C); margin: 0 0 20px; }
    .host ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
    .host-link { display: grid; grid-template-columns: 14px 1fr; gap: 2px 12px; align-items: center; padding: 16px; min-height: 44px; border-radius: 16px; background: #fff; border: 1px solid #C9D3C4; color: inherit; text-decoration: none; }
    .host-link:hover, .host-link:focus-visible { border-color: #177A3E; outline: 3px solid #177A3E; outline-offset: 2px; }
    .host-dot { width: 14px; height: 14px; border-radius: 50%; grid-row: span 2; }
    .host-name { font-weight: 700; font-size: 17px; }
    .host-meta { font-size: 14px; color: #46584C; }
    .host-tag { display: inline-block; padding: 2px 10px; border-radius: 999px; background: #F4F7F2; border: 1px solid #C9D3C4; font-size: 13px; }
  </style>
</head>
<body>
  <main class="host">
    <h1>Demo pharmacies in ${escapeHtml(place.name)}</h1>
    <p>Each pharmacy runs its own site with its own assistant. MedicineLink asks them for you. <span class="host-tag">Sample data</span></p>
    <ul>${rows}
    </ul>
    <p style="margin-top:24px"><a href="https://medicinelink.pages.dev/" data-site-link="patient">Search all of them on MedicineLink</a></p>
  </main>
  <script>if (['localhost','127.0.0.1'].includes(location.hostname)) document.querySelectorAll('[data-site-link="patient"]').forEach((a) => { a.href = 'http://localhost:8000/'; });</script>
</body>
</html>
`;
}

function host404(place) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Page not found — MedicineLink pharmacies in ${escapeHtml(place.name)}</title>
<link rel="stylesheet" href="/brand/fonts/fonts.css"><link rel="stylesheet" href="/brand/tokens.css"><link rel="stylesheet" href="/brand/care.css"></head>
<body style="margin:0"><main style="max-width:560px;margin:0 auto;padding:48px 20px">
<h1>Page not found</h1><p>This page does not exist.</p>
<p><a href="/">See the pharmacies in ${escapeHtml(place.name)}</a> · <a href="https://medicinelink.pages.dev/">Back to search</a></p>
</main></body></html>
`;
}

const CORS = `    Access-Control-Allow-Origin = "*"
    Access-Control-Allow-Methods = "GET, OPTIONS"
    Access-Control-Allow-Headers = "Content-Type"`;

function netlifyToml(place, slugs) {
  const blocks = [];
  for (const slug of slugs) {
    blocks.push(`[[headers]]
  for = "/${slug}/bridge/*"
  [headers.values]
${CORS}
    Content-Security-Policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' ${WORKER}"`);
    for (const f of ['agent-manifest.json', 'pharmacy.network.json', 'stock.json', 'profile.json', 'links.json', 'config.json']) {
      blocks.push(`[[headers]]
  for = "/${slug}/${f}"
  [headers.values]
${CORS}`);
    }
  }
  blocks.push(`[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self' ${WORKER} https://openrouter.ai https://api.openai.com https://api.otari.ai https://eu.api.otari.ai; frame-src 'self'"
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"`);
  return `# Generated by pharmacy-kit/build.js for ${place.host}. Do not edit.\n# Five demo pharmacies, each at its own base path with its own agent-manifest.json.\n\n${blocks.join('\n\n')}\n`;
}

/** Each pharmacy's runtime/, brand/ and data/ are the host's shared copies. */
export function redirectsFile() {
  return `# Generated by pharmacy-kit/build.js. The five pharmacies share one copy of these folders.\n${SHARED.map((d) => `/:slug/${d}/*  /${d}/:splat  200`).join('\n')}\n`;
}

function buildPlace(place, outRoot, now) {
  const outDir = join(outRoot, place.id);
  assertSafeOutput(outDir);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  copyRuntime(join(outDir, 'runtime'));
  copyDir(BRAND_SOURCE, join(outDir, 'brand'));
  mkdirSync(join(outDir, 'data'), { recursive: true });
  writeFileSync(join(outDir, 'data', 'medicine-names.json'), JSON.stringify(medicineNames()) + '\n');

  const built = [];
  for (const p of place.pharmacies) {
    const res = buildPharmacy(join(placesDir, place.id, p.id), join(outDir, p.id), now);
    if (!res) return null;
    built.push(res);
  }
  writeFileSync(join(outDir, 'index.html'), hostIndex(place, built));
  writeFileSync(join(outDir, '404.html'), host404(place));
  writeFileSync(join(outDir, '_redirects'), redirectsFile());
  const toml = netlifyToml(place, place.pharmacies.map((p) => p.id));
  writeFileSync(join(outDir, 'netlify.toml'), toml);
  // Cloudflare Pages reads _headers: the same headers, from the same rules.
  writeFileSync(join(outDir, '_headers'), headersFromNetlify(toml, { source: 'netlify.toml (pharmacy-kit/build.js)' }));
  console.log(`✓ ${place.id} → ${relative(ROOT, outDir)} (${built.map((b) => `${b.profile.id} ${b.items}`).join(', ')})`);
  return built;
}

/**
 * shared/brand/demo-names.js: the demo pharmacies' names, for brand/demo-label.js, which
 * shows "(demo)" after each one wherever it appears. Written before the brand folder is
 * copied; scripts/copy-brand.mjs takes it to the other sites.
 */
function writeDemoNames(directory) {
  const names = directory.places.flatMap((pl) => pl.pharmacies.map((p) => p.name)).sort();
  writeFileSync(join(BRAND_SOURCE, 'demo-names.js'), `// Generated by pharmacy-kit/build.js from pharmacy-kit/places/places.json. Do not edit.
// Every name here is a demo (sample data) pharmacy: brand/demo-label.js labels it "(demo)".
export const DEMO_NAMES = ${JSON.stringify(names, null, 2)};
`);
}

// ── Derived files: worker directory, patient-app places, legacy redirects ───
function writeDerived(directory, profiles) {
  const pharmacies = {};
  for (const p of profiles) {
    const place = directory.places.find((pl) => pl.id === p.place);
    const port = new URL(place.local).port;
    pharmacies[p.id] = {
      name: p.name,
      place: p.place,
      origins: [place.host, `http://localhost:${port}`, `http://127.0.0.1:${port}`],
      pin_secret: `PIN_${p.id.toUpperCase().replace(/-/g, '_')}`,
    };
  }
  writeFileSync(join(ROOT, 'router', 'src', 'pharmacies.gen.js'), `// Generated by pharmacy-kit/build.js from pharmacy-kit/places/places.json. Do not edit.
// Each demo pharmacy's id, the origins its own site is served from (live, then local),
// and the worker secret that holds its Requests-screen PIN.
export const PHARMACIES = ${JSON.stringify(pharmacies, null, 2)};
`);
  mkdirSync(join(ROOT, 'patient-app', 'data'), { recursive: true });
  writeFileSync(join(ROOT, 'patient-app', 'data', 'places.json'), JSON.stringify(directory, null, 2) + '\n');

  const redirectsRoot = join(__dir, 'redirects');
  rmSync(redirectsRoot, { recursive: true, force: true });
  for (const p of profiles.filter((x) => x.legacy_id)) {
    const dir = join(redirectsRoot, `ml-${p.legacy_id}`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, '_redirects'), `# ml-${p.legacy_id}.netlify.app moved. Generated by pharmacy-kit/build.js.\n/*  ${p.base_url}:splat  301!\n`);
    writeFileSync(join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${escapeHtml(p.base_url)}"><title>${escapeHtml(p.name)} (demo) has moved</title></head><body><p>${escapeHtml(p.name)} (demo) has moved to <a href="${escapeHtml(p.base_url)}">${escapeHtml(p.base_url)}</a>.</p></body></html>\n`);
  }
}

// Main
const argv = process.argv.slice(2);
let outRoot = HOSTS_DIR;
const wanted = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--all') continue;
  if (argv[i] === '--places') {
    if (!argv[i + 1]) { console.error('--places needs a directory'); process.exit(1); }
    placesDir = resolve(argv[++i]);
    continue;
  }
  if (argv[i] === '--out') {
    if (!argv[i + 1]) { console.error('--out needs a directory'); process.exit(1); }
    outRoot = resolve(argv[++i]);
    continue;
  }
  wanted.push(argv[i]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = JSON.parse(readFileSync(join(placesDir, 'places.json'), 'utf8'));
  if (placesDir === PLACES_DIR) writeDemoNames(directory);
  // One timestamp for the whole build, so every pharmacy's list says the same update time.
  const now = process.env.STOCK_BUILD_TIME ? new Date(process.env.STOCK_BUILD_TIME) : new Date();
  let failed = 0;
  const profiles = [];
  for (const place of directory.places) {
    if (wanted.length && !wanted.includes(place.id)) continue;
    const built = buildPlace(place, outRoot, now);
    if (!built) { failed++; continue; }
    profiles.push(...built.map((b) => b.profile));
  }
  if (!wanted.length && outRoot === HOSTS_DIR && placesDir === PLACES_DIR && !failed) writeDerived(directory, profiles);
  if (failed) { console.error(`\n${failed} place(s) failed to build.`); process.exit(1); }
}
