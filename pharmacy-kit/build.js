#!/usr/bin/env node
/**
 * Pharmacy Kit build script.
 * Usage:
 *   node build.js                    # builds sites/pharmacy-1, 2, 3
 *   node build.js sites/pharmacy-1   # builds one site
 *   node build.js --all              # same as default
 *   node build.js --out <dir>        # writes <dir>/<site-id>/ instead of <site>/dist/
 *
 * Input:  <site>/profile.json + <site>/stock.csv
 * Output: <site>/dist/   (copy of template, with generated stock.json + injected profile)
 */

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, statSync, existsSync, rmSync } from 'node:fs';
import { join, resolve, dirname, basename, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCsv } from './validate.js';
import { copyRuntime, SOURCE as RUNTIME_SOURCE } from '../scripts/runtime-copy.mjs';

const __dir = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = join(__dir, 'template');
const SITES_DIR = join(__dir, 'sites');
const BRAND_SOURCE = join(__dir, '..', 'shared', 'brand');

function privacyDefaults(privacy) {
  return { show_quantity: false, show_price: 'exact', listing: 'full', ...privacy };
}

function formatN(n) {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function priceBand(priceNgn) {
  const n = Number(priceNgn);
  if (!n || n <= 0) return null;
  if (n < 1000) return 'Under ₦1,000';
  const lower = Math.floor(n / 1000) * 1000;
  return `₦${formatN(lower)}–${formatN(lower + 1000)}`;
}

function quantityBand(qty) {
  const n = Number(qty);
  if (n <= 0) return 'out';
  if (n <= 10) return 'few';
  return 'plenty';
}

function parseCsvLine(line) {
  const result = [];
  let cur = '', inQuote = false;
  for (const ch of line) {
    if (ch === '"') { inQuote = !inQuote; continue; }
    if (ch === ',' && !inQuote) { result.push(cur); cur = ''; continue; }
    cur += ch;
  }
  result.push(cur);
  return result;
}

function csvToStockJson(csvPath, pharmacyId, privacy) {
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
    last_updated: new Date().toISOString(),
    privacy: priv,
    items,
  };
}

function copyDir(src, dest) {
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src)) {
    const srcPath = join(src, entry);
    const destPath = join(dest, entry);
    if (statSync(srcPath).isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      copyFileSync(srcPath, destPath);
    }
  }
}

function escapeHtml(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Accent override block for sites that define brand_color_hover; otherwise the whole line is removed. */
function accentOverride(profile) {
  if (!profile.brand_color_hover) return null;
  const name = escapeHtml(profile.name);
  const accent = escapeHtml(profile.brand_color || '#0ea5e9').toUpperCase();
  const hover = escapeHtml(profile.brand_color_hover);
  return `<!-- ${name} accent override -->\n  <style>:root { --ml-accent: ${accent}; --ml-accent-hover: ${hover}; }</style>`;
}

const HEX6 = /^#[0-9a-f]{6}$/i;

function relativeLuminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Brand colour block for the restyled template. Sets --ph-accent and --color-accent from
 * profile.accent (preferred) or profile.brand_color. Checks contrast with white at ≥4.5:1
 * and falls back to --ml-green-700 (#177A3E) with a warning if the colour fails.
 */
function brandOverride(profile) {
  let hex = String(profile.accent || profile.brand_color || '');
  if (!HEX6.test(hex)) return null;
  const lum = relativeLuminance(hex);
  const contrastWithWhite = 1.05 / (lum + 0.05);
  if (contrastWithWhite < 4.5) {
    console.warn(`[build] ${profile.name}: accent ${hex} contrast ${contrastWithWhite.toFixed(2)}:1 < 4.5 — falling back to #177A3E`);
    hex = '#177A3E';
  }
  return `<style>:root { --ph-accent: ${hex.toUpperCase()}; --color-accent: ${hex.toUpperCase()}; }</style>`;
}

function injectProfile(htmlPath, profile, stockSummary) {
  let html = readFileSync(htmlPath, 'utf-8');
  const brand = brandOverride(profile);
  html = html.replace(/^([ \t]*)\{\{BRAND_OVERRIDE\}\}[ \t]*(\r?\n|$)/m,
    (_m, indent, nl) => (brand === null ? '' : indent + brand + nl));
  const override = accentOverride(profile);
  html = html.replace(/^([ \t]*)\{\{ACCENT_OVERRIDE\}\}[ \t]*(\r?\n|$)/m,
    (_m, indent, nl) => (override === null ? '' : indent + override + nl));
  const e = escapeHtml;
  html = html
    .replace(/\{\{PHARMACY_NAME\}\}/g, () => e(profile.name))
    .replace(/\{\{PHARMACY_ADDRESS\}\}/g, () => e(profile.address))
    .replace(/\{\{PHARMACY_PHONE\}\}/g, () => e(profile.phone || ''))
    .replace(/\{\{PHARMACY_WHATSAPP\}\}/g, () => e(profile.whatsapp || ''))
    .replace(/\{\{PHARMACY_HOURS_MON_SAT\}\}/g, () => e(profile.hours?.['mon-sat'] || ''))
    .replace(/\{\{PHARMACY_HOURS_SUN\}\}/g, () => e(profile.hours?.sun || ''))
    .replace(/\{\{PHARMACY_ID\}\}/g, () => e(profile.id))
    .replace(/\{\{PHARMACY_LAT\}\}/g, () => e(profile.lat ?? ''))
    .replace(/\{\{PHARMACY_LNG\}\}/g, () => e(profile.lng ?? ''))
    .replace(/\{\{PHARMACY_BRAND_COLOR\}\}/g, () => e(profile.brand_color || '#0ea5e9'))
    .replace(/\{\{DEMO_LABEL\}\}/g, profile.demo ? '<!-- demo pharmacy -->' : '')
    .replace(/\{\{STOCK_ITEM_COUNT\}\}/g, () => String(stockSummary.itemCount));
  writeFileSync(htmlPath, html, 'utf-8');
}

/**
 * Render a JSON template by text replacement so the template's formatting is kept.
 * The value is JSON-escaped, so a quote in the name cannot break the JSON.
 * The result is parsed to prove it is valid.
 */
function renderJsonFile(path, profile) {
  const escaped = JSON.stringify(String(profile.name ?? '')).slice(1, -1);
  const text = readFileSync(path, 'utf-8').replace(/\{\{PHARMACY_NAME\}\}/g, () => escaped);
  JSON.parse(text);
  writeFileSync(path, text, 'utf-8');
}

/** Same replacement for the HOCON source, with the name escaped as inside a JSON string. */
function renderTextFile(path, profile) {
  if (!existsSync(path)) return;
  const escaped = JSON.stringify(String(profile.name ?? '')).slice(1, -1);
  writeFileSync(path, readFileSync(path, 'utf-8').replace(/\{\{PHARMACY_NAME\}\}/g, () => escaped), 'utf-8');
}

/** Refuse to clear or write anywhere that overlaps a source folder. */
function assertSafeOutput(outDir, siteDir) {
  const inside = (child, parent) => {
    const r = relative(parent, child);
    return r === '' || (!r.startsWith('..') && !isAbsolute(r));
  };
  for (const p of [RUNTIME_SOURCE, BRAND_SOURCE, TEMPLATE_DIR]) {
    if (inside(outDir, p) || inside(p, outDir)) {
      throw new Error(`Refusing to use output dir that overlaps a source folder: ${outDir}`);
    }
  }
  if (inside(siteDir, outDir) || outDir === siteDir) {
    throw new Error(`Refusing to use output dir that contains the site: ${outDir}`);
  }
}

function buildSite(siteDir, outRoot) {
  const profilePath = join(siteDir, 'profile.json');
  const csvPath = join(siteDir, 'stock.csv');
  const siteId = basename(siteDir);
  const distDir = outRoot ? join(outRoot, siteId) : join(siteDir, 'dist');

  if (!existsSync(profilePath)) { console.error(`✗ ${siteId}: missing profile.json`); return false; }
  if (!existsSync(csvPath)) { console.error(`✗ ${siteId}: missing stock.csv`); return false; }

  const { ok, errors } = validateCsv(csvPath);
  if (!ok) {
    console.error(`✗ ${siteId}: stock.csv invalid`);
    errors.forEach(e => console.error('  ', e));
    return false;
  }

  const profile = JSON.parse(readFileSync(profilePath, 'utf-8'));
  const stockData = csvToStockJson(csvPath, profile.id || siteId, profile.privacy || {});

  assertSafeOutput(distDir, siteDir);

  // Start from an empty output folder, then copy template, runtime and brand
  rmSync(distDir, { recursive: true, force: true });
  copyDir(TEMPLATE_DIR, distDir);
  copyRuntime(join(distDir, 'runtime'));
  copyDir(BRAND_SOURCE, join(distDir, 'brand'));

  // Write generated files
  writeFileSync(join(distDir, 'stock.json'), JSON.stringify(stockData, null, 2), 'utf-8');

  // Render the network source and every file build_network.mjs generated from it in
  // the template. The same text replacement in source and outputs keeps
  // `build_network.mjs <dist>/pharmacy.hocon --check` up to date (CI runs it).
  for (const f of [
    'agent-manifest.json', 'pharmacy.network.json', 'agent-mcp.json',
    '.well-known/nsdeploy.json', '.well-known/nsdeploy-agent.json', 'bridge/agent-manifest.json',
  ]) {
    const p = join(distDir, f);
    if (existsSync(p)) renderJsonFile(p, profile);
  }
  renderTextFile(join(distDir, 'pharmacy.hocon'), profile);

  // Inject the profile into every page at the site root (index, requests, upload-stock, …)
  for (const page of readdirSync(distDir).filter(f => f.endsWith('.html'))) {
    injectProfile(join(distDir, page), profile, { itemCount: stockData.items.length });
  }
  // Write profile.json into dist so the network can load it
  writeFileSync(join(distDir, 'profile.json'), JSON.stringify(profile, null, 2), 'utf-8');

  console.log(`✓ ${siteId} → ${distDir} (${stockData.items.length} items, updated ${stockData.last_updated})`);
  return true;
}

// Main
const argv = process.argv.slice(2);
let outRoot = null;
const positional = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--all') continue;
  if (argv[i] === '--out') {
    if (!argv[i + 1]) { console.error('--out needs a directory'); process.exit(1); }
    outRoot = resolve(argv[++i]);
    continue;
  }
  positional.push(argv[i]);
}
const targets = positional.length > 0
  ? positional.map(a => resolve(a))
  : readdirSync(SITES_DIR).map(d => join(SITES_DIR, d)).filter(d => statSync(d).isDirectory());

let failed = 0;
for (const siteDir of targets) {
  if (!buildSite(siteDir, outRoot)) failed++;
}
if (failed) { console.error(`\n${failed} site(s) failed to build.`); process.exit(1); }