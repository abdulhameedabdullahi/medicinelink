#!/usr/bin/env node
/**
 * Pharmacy Kit build script.
 * Usage:
 *   node build.js                    # builds sites/pharmacy-1, 2, 3
 *   node build.js sites/pharmacy-1   # builds one site
 *   node build.js --all              # same as default
 *
 * Input:  <site>/profile.json + <site>/stock.csv
 * Output: <site>/dist/   (copy of template, with generated stock.json + injected profile)
 */

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateCsv } from './validate.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_DIR = join(__dir, 'template');
const SITES_DIR = join(__dir, 'sites');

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

function injectProfile(htmlPath, profile, stockSummary) {
  let html = readFileSync(htmlPath, 'utf-8');
  html = html
    .replace(/\{\{PHARMACY_NAME\}\}/g, profile.name)
    .replace(/\{\{PHARMACY_ADDRESS\}\}/g, profile.address)
    .replace(/\{\{PHARMACY_PHONE\}\}/g, profile.phone || '')
    .replace(/\{\{PHARMACY_WHATSAPP\}\}/g, profile.whatsapp || '')
    .replace(/\{\{PHARMACY_HOURS_MON_SAT\}\}/g, profile.hours?.['mon-sat'] || '')
    .replace(/\{\{PHARMACY_HOURS_SUN\}\}/g, profile.hours?.sun || '')
    .replace(/\{\{PHARMACY_ID\}\}/g, profile.id)
    .replace(/\{\{PHARMACY_LAT\}\}/g, profile.lat ?? '')
    .replace(/\{\{PHARMACY_LNG\}\}/g, profile.lng ?? '')
    .replace(/\{\{PHARMACY_BRAND_COLOR\}\}/g, profile.brand_color || '#0ea5e9')
    .replace(/\{\{DEMO_LABEL\}\}/g, profile.demo ? '<!-- demo pharmacy -->' : '')
    .replace(/\{\{STOCK_ITEM_COUNT\}\}/g, stockSummary.itemCount);
  writeFileSync(htmlPath, html, 'utf-8');
}

function buildSite(siteDir) {
  const profilePath = join(siteDir, 'profile.json');
  const csvPath = join(siteDir, 'stock.csv');
  const distDir = join(siteDir, 'dist');
  const siteId = basename(siteDir);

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

  // Copy template → dist
  copyDir(TEMPLATE_DIR, distDir);

  // Write generated files
  writeFileSync(join(distDir, 'stock.json'), JSON.stringify(stockData, null, 2), 'utf-8');

  // Write manifest with the pharmacy's network name
  const manifest = {
    networks: [{ name: 'pharmacy', front_man: 'pharmacy_desk', hocon: 'pharmacy.network.json' }],
    llm_router: {
      base_url: 'https://ml-router.medicinelink.workers.dev/api/v1',
      mock: false,
      publisher_funded: true,
      byok_router: 'https://openrouter.ai/api/v1',
    },
  };
  writeFileSync(join(distDir, 'agent-manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');

  // Inject profile into index.html
  const htmlPath = join(distDir, 'index.html');
  if (existsSync(htmlPath)) {
    injectProfile(htmlPath, profile, { itemCount: stockData.items.length });
  }

  // Write profile.json into dist so the network can load it
  writeFileSync(join(distDir, 'profile.json'), JSON.stringify(profile, null, 2), 'utf-8');

  console.log(`✓ ${siteId} → ${distDir} (${stockData.items.length} items, updated ${stockData.last_updated})`);
  return true;
}

// Main
const args = process.argv.slice(2).filter(a => a !== '--all');
const targets = args.length > 0
  ? args.map(a => resolve(a))
  : readdirSync(SITES_DIR).map(d => join(SITES_DIR, d)).filter(d => statSync(d).isDirectory());

let failed = 0;
for (const siteDir of targets) {
  if (!buildSite(siteDir)) failed++;
}
if (failed) { console.error(`\n${failed} site(s) failed to build.`); process.exit(1); }
