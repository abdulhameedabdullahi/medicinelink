// Mocked browser tests for the patient-app result cards and the checker failure paths.
//
// Every result is labelled "[mocked]": the engine is replaced by a stub that dispatches
// `ml-show-results` (the event the real show_results action fires). No model, no network,
// no pharmacy site is involved. Needs playwright-core and a local Chrome; if either is
// missing the suite prints SKIPPED and exits 0 WITHOUT having passed anything.
// Run with: npm run test:browser   (deliberately not part of `npm test`)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../patient-app');
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find(p => fs.existsSync(p));
let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { /* handled below */ }
if (!chromium || !chromePath) {
  console.log(`SKIPPED [mocked] browser tests: ${!chromium ? 'playwright-core is not installed' : 'Chrome not found'}. Nothing was run.`);
  process.exit(0);
}

const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}`;

const out = [];
let failures = 0;
const log = (ok, msg) => { if (!ok) failures++; out.push(`${ok ? 'PASS' : 'FAIL'}  [mocked] ${msg}`); };
async function suiteLayout(browser) {
  const MOCK = [
    { pharmacy_name: 'Alpha Pharmacy', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsules', availability: 'plenty', price_ngn: 1500, prescription_only: true, pharmacy_phone: '+2348000000001', pharmacy_whatsapp: '+2348000000001' },
    { pharmacy_name: 'Beta <img src=x onerror="window.__xss=1"> "Chem\'s"', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsules', availability: 'few', price_ngn: 900 },
    { pharmacy_name: 'Gamma Stores', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsules', availability: 'out', price_ngn: 700 },
    { pharmacy_name: 'Delta Meds', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsules', availability: 'unknown', price_ngn: 1200 },
  ];


  for (const width of [360, 768, 1200]) {
    out.push(`\n===== ${width}px =====`);
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e))); page.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url()); }); page.on('requestfailed', r => errors.push('REQFAIL ' + r.url()));
    await page.goto(base);
    await page.waitForLoadState('load'); await page.waitForTimeout(3000);

    log(await page.locator('#btn-filter').isDisabled(), 'filter button disabled before results');
    log(await page.evaluate(() => document.getElementById('results-section').classList.contains('hidden')), 'results section hidden before search');

    // fake engine
    await page.evaluate((mock) => {
      window.__nsweb = { engine: { runTurn: async () => {
        await new Promise(r => setTimeout(r, 600));
        document.dispatchEvent(new CustomEvent('ml-show-results', { detail: { query: 'amoxicillin 500 mg', results: mock } }));
        return { text: '' };
      } } };
    }, MOCK);

    await page.fill('#search-input', 'amoxicillin 500 mg near Sabon Gari');
    await page.click('#btn-search');
    await page.waitForTimeout(250);
    const loading = await page.evaluate(() => ({
      busy: document.getElementById('results-body').getAttribute('aria-busy'),
      skel: document.querySelectorAll('.result-card--skeleton').length,
      skelBg: getComputedStyle(document.querySelector('.skeleton')).backgroundColor,
      neutral: getComputedStyle(document.documentElement).getPropertyValue('--color-neutral-bg').trim(),
    }));
    log(loading.busy === 'true' && loading.skel === 3, `loading: aria-busy=${loading.busy}, skeleton cards=${loading.skel}`);

    await page.waitForSelector('.result-card:not(.result-card--skeleton)');
    log(await page.evaluate(() => !document.getElementById('results-body').hasAttribute('aria-busy')), 'aria-busy removed after results');
    log(!(await page.locator('#btn-filter').isDisabled()), 'filter button enabled after results appear');
    await page.click('#btn-filter');
    log(await page.evaluate(() => document.activeElement?.textContent.trim() === 'Recommended'), 'filter button moves focus to first chip');

    // cards
    const data = await page.evaluate(() => [...document.querySelectorAll('#results-body > .result-card')].map(c => ({
      role: c.getAttribute('role'),
      name: c.querySelector('.card-name')?.textContent,
      product: c.querySelector('.card-product')?.textContent,
      pills: [...c.querySelectorAll('.pill')].map(p => p.textContent.trim()),
      btnDisabled: c.querySelector('.btn-reserve')?.disabled,
      btnH: c.querySelector('.btn-reserve')?.getBoundingClientRect().height,
      attrs: c.querySelector('.btn-reserve') ? Object.fromEntries([...c.querySelector('.btn-reserve').attributes].filter(a => a.name.startsWith('data-')).map(a => [a.name, a.value])) : null,
      extraRows: ['.card-distance', '.card-address', '.card-updated'].filter(s => c.querySelector(s)),
    })));
    log(data.length === 4 && data.every(d => d.role === 'listitem'), `4 cards each role=listitem (got ${data.length})`);
    const byName = n => data.find(d => d.name.startsWith(n));
    log(JSON.stringify(byName('Alpha').pills) === JSON.stringify(['In stock', '₦1,500', 'Not checked', 'Prescription needed']), 'Alpha pills: ' + JSON.stringify(byName('Alpha').pills));
    log(JSON.stringify(byName('Beta').pills) === JSON.stringify(['Few left', '₦900', 'Not checked']), 'Beta pills: ' + JSON.stringify(byName('Beta').pills));
    log(JSON.stringify(byName('Gamma').pills) === JSON.stringify(['Out of stock', '₦700', 'Not checked']), 'Gamma pills: ' + JSON.stringify(byName('Gamma').pills));
    log(JSON.stringify(byName('Delta').pills) === JSON.stringify(['Not reported', '₦1,200', 'Not checked']), 'Delta pills: ' + JSON.stringify(byName('Delta').pills));
    log(byName('Alpha').product === 'Amoxicillin 500 mg capsules', 'product line: ' + byName('Alpha').product);
    log(byName('Gamma').btnDisabled === true && byName('Delta').btnDisabled === false && byName('Alpha').btnDisabled === false, 'Reserve disabled only for out; enabled for unknown/few/plenty');
    log(byName('Alpha').extraRows.length === 0, 'no distance/address/updated elements when data missing');
    log(byName('Alpha').btnH === 48, 'Reserve height = ' + byName('Alpha').btnH);
    const expectedAttrs = ['data-pharmacy-id', 'data-pharmacy-name', 'data-pharmacy-phone', 'data-pharmacy-whatsapp', 'data-medicine', 'data-strength', 'data-form', 'data-price'];
    log(data.every(d => d.attrs && expectedAttrs.every(a => a in d.attrs) && Object.keys(d.attrs).length === 8), 'all 8 data-* attributes on every Reserve button');
    out.push('   Alpha attrs: ' + JSON.stringify(byName('Alpha').attrs));

    // XSS
    const xss = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#results-body img').length, name: [...document.querySelectorAll('.btn-reserve')].map(b => b.dataset.pharmacyName).find(n => n.startsWith('Beta')) }));
    log(!xss.flag && xss.imgs === 0 && xss.name.includes('<img'), `XSS payload rendered as text (flag=${xss.flag}, imgs=${xss.imgs}, attr kept literally)`);

    // Reserve -> overlay
    await page.click('.btn-reserve[data-pharmacy-name=\"Alpha Pharmacy\"]');
    const ov = await page.evaluate(() => ({ hidden: document.getElementById('reservation-overlay').classList.contains('hidden'), text: document.getElementById('reservation-details').textContent.replace(/\s+/g, ' '), ds: { ...document.getElementById('reservation-overlay').dataset } }));
    log(!ov.hidden && /Alpha Pharmacy/.test(ov.text) && /Amoxicillin 500 mg capsules/.test(ov.text) && /1,500/.test(ov.text), 'Reserve opens overlay: ' + ov.text.trim());
    out.push('   overlay dataset: ' + JSON.stringify(ov.ds));
    await page.click('#btn-cancel-reservation');

    // disabled Reserve click does nothing
    await page.locator('.btn-reserve:disabled').click({ force: true }).catch(() => {});
    log(await page.evaluate(() => document.getElementById('reservation-overlay').classList.contains('hidden')), 'disabled Reserve does not open overlay');

    // sorting chips
    const order = () => page.evaluate(() => [...document.querySelectorAll('#results-body .card-name')].map(n => n.textContent.slice(0, 5)));
    const before = await order();
    await page.click('.sort-chip[data-sort="price"]');
    const afterPrice = await order();
    const selVal = await page.inputValue('#sort-select');
    log(selVal === 'price' && JSON.stringify(before) !== JSON.stringify(afterPrice) && JSON.stringify(afterPrice) === JSON.stringify(['Gamma', 'Beta ', 'Delta', 'Alpha']), `Lowest price chip: select=${selVal}, order ${before.join(',')} -> ${afterPrice.join(',')}`);
    log(await page.evaluate(() => document.querySelector('.sort-chip[data-sort="price"]').getAttribute('aria-pressed') === 'true' && document.querySelector('.sort-chip[data-sort="default"]').getAttribute('aria-pressed') === 'false'), 'single-choice chip state (aria-pressed)');
    await page.click('#chip-instock');
    const stockOnly = await order();
    log(await page.isChecked('#filter-instock') && stockOnly.length === 2 && !stockOnly.includes('Gamma') && !stockOnly.includes('Delta'), 'In stock only chip: checkbox checked, cards ' + stockOnly.join(','));
    await page.click('#chip-instock');
    log((await order()).length === 4, 'In stock only chip toggles back off');
    await page.click('.sort-chip[data-sort="default"]');
    log((await order()).join() === before.join(), 'Recommended chip restores original order');
    // hidden select still works directly
    await page.selectOption('#sort-select', 'price', { force: true }).catch(() => {});
    log(await page.evaluate(() => document.querySelector('.sort-chip[data-sort="price"]').getAttribute('aria-pressed') === 'true'), 'direct #sort-select change syncs chips');
    await page.click('.sort-chip[data-sort="default"]');

    // layout
    const layout = await page.evaluate(() => {
      const cols = getComputedStyle(document.getElementById('results-body')).gridTemplateColumns.split(' ').length;
      const sel = getComputedStyle(document.getElementById('sort-select'));
      const sr = document.getElementById('sort-select').getBoundingClientRect();
      const mins = [...document.querySelectorAll('.sort-chip,.btn-reserve,.map-btn,#btn-search,.btn-example,.filter-btn')].map(e => [e.className.split(' ')[0] || e.id, Math.round(e.getBoundingClientRect().height)]);
      return { cols, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, selDisplay: sel.display, selSize: [sr.width, sr.height], ctrlSize: (r => [r.width, r.height])(document.querySelector('.results-controls').getBoundingClientRect()), mins, bg: getComputedStyle(document.body).backgroundColor, container: getComputedStyle(document.querySelector('.container')).maxWidth, mapDisabled: document.getElementById('btn-map').disabled, mapText: document.getElementById('btn-map').textContent, searchH: document.querySelector('.search-row').getBoundingClientRect().height };
    });
    const expectCols = width >= 720 ? 2 : 1;
    log(layout.cols === expectCols, `grid columns = ${layout.cols} (expected ${expectCols})`);
    log(!layout.overflowX, 'no horizontal page overflow');
    log(layout.selDisplay !== 'none' && layout.ctrlSize[0] <= 1 && layout.ctrlSize[1] <= 1, 'sort select hidden visually but not display:none');
    log(layout.searchH === 52, 'search pill height ' + layout.searchH);
    log(layout.mins.filter(([n]) => n !== 'filter-btn').every(([, h]) => h >= 44), 'buttons/chips >= 44px: ' + JSON.stringify(layout.mins));
    log(layout.mapDisabled && layout.mapText === 'Map (coming soon)', 'map button disabled with label');

    // focus ring
    await page.focus('.btn-reserve:not(:disabled) >> nth=0');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return `${s.outlineWidth} ${s.outlineStyle} ${s.outlineColor} offset ${s.outlineOffset}`; });
    log(/^3px solid/.test(ring) && /offset 2px/.test(ring), 'focus ring: ' + ring);

    // banned words
    const text = await page.evaluate(() => document.body.innerText);
    const banned = text.match(/\b(genuine|safe|verified|authentic|cart|checkout|pay)\b/gi);
    log(!banned, 'no banned words in visible text' + (banned ? ': ' + banned : ''));


    // rich data via results.js directly (fields the live event mapping does not supply)
    const rich = await page.evaluate(async () => {
      const m = await import('/js/results.js');
      const body = document.getElementById('results-body');
      const item = (o) => ({ medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsules', availability: 'plenty', ...o });
      const rs = [
        { pharmacy_id: 'a', pharmacy_name: 'Rich One', address: 'Sabon Gari, Kano', distance_km: 1.2, last_updated: new Date(Date.now() - 2 * 3600e3).toISOString(), nafdac_status: 'registered', items: [item({ price_ngn: 1500 })], found: true },
        { pharmacy_id: 'b', pharmacy_name: 'Rich Two', nafdac_status: 'not_found', items: [item({ price_range: '1200-1800' })], found: true },
        { pharmacy_id: 'c', pharmacy_name: 'Rich Three', nafdac_status: 'ambiguous', items: [item({ price_policy: 'hidden', price_ngn: 5 })], found: true },
        { pharmacy_id: 'd', pharmacy_name: 'Rich Four', nafdac_status: 'expired', items: [item({ price_ngn: 12000 })], found: true },
        { pharmacy_id: 'e', pharmacy_name: 'Rich Five', nafdac_status: 'weird<script>', items: [item({})], found: true },
        { pharmacy_id: 'f', pharmacy_name: 'Timeout Pharm', error: 'Timeout <b>x</b>' },
      ];
      m.renderResults(rs, body);
      const cards = [...body.querySelectorAll('.result-card')];
      const err = body.querySelector('.state-block--error');
      const first = cards[0];
      const r = {
        err: err?.textContent, errFirst: body.firstElementChild === err, nCards: cards.length,
        pills: cards.map(c => [...c.querySelectorAll('.pill')].map(p => p.textContent.trim())),
        icons: cards.map(c => c.querySelectorAll('.pill .pill-icon').length),
        distance: first.querySelector('.card-distance')?.textContent, address: first.querySelector('.card-address')?.textContent, updated: first.querySelector('.card-updated')?.textContent,
        errRaw: body.innerHTML.includes('Timeout <b>'),
        errBg: getComputedStyle(err).backgroundColor, bad: getComputedStyle(document.documentElement).getPropertyValue('--color-bad-bg').trim(),
      };
      m.renderResults([], body);
      r.empty = body.textContent.trim(); r.emptyAlign = getComputedStyle(body.querySelector('.state-block')).textAlign;
      m.renderResults([rs[0], rs[5]], body, {});
      r.partial = [body.querySelectorAll('.state-block--error').length, body.querySelectorAll('.result-card').length];
      return r;
    });
    const want = [['In stock', '₦1,500', 'Registration found'], ['In stock', '₦1,200–₦1,800', 'Not found in register'], ['In stock', 'Ask pharmacy', 'Needs review'], ['In stock', '₦12,000', 'Registration expired'], ['In stock', 'Not checked']];
    log(JSON.stringify(rich.pills.slice(0, 5)) === JSON.stringify(want), 'rich pills: ' + JSON.stringify(rich.pills.slice(0, 5)));
    log(rich.icons.slice(0, 5).every(n => n === 1), 'shield icon in every NAFDAC pill');
    log(rich.distance === '1.2 km' && rich.address === 'Sabon Gari, Kano' && rich.updated === 'Updated 2h ago', `distance/address/updated shown: ${rich.distance} | ${rich.address} | ${rich.updated}`);
    log(rich.err === 'Some pharmacies did not respond.' && rich.errFirst && rich.nCards === 5 && !rich.errRaw, 'error block first, partial cards still show, raw error text not rendered');
    log(rich.empty === 'No pharmacy has reported this product yet. Try a different spelling or a nearby area.' && rich.emptyAlign === 'center', 'empty state text + centered');
    log(rich.partial[0] === 1 && rich.partial[1] === 1, 'one error block + 1 card with mixed input');
    log(rich.errBg === 'rgb(253, 224, 220)', 'error bg = --color-bad-bg (' + rich.errBg + ')');
    log(errors.length === 0, 'no page JS errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
    await ctx.close();
  }
}

async function suiteDetails(browser) {
  // 1. schema check from the real site-actions.js
  const registered = [];
  const mod = await import(pathToFileURL(path.join(ROOT, 'site-actions.js')).href);
  mod.registerActions({ register: a => registered.push(a) });
  const sr = registered.find(a => a.name === 'show_results');
  const props = sr.inputSchema.properties.results.items.properties;
  const iso = sr.inputSchema.properties.results.items;
  log(iso.additionalProperties === false, 'schema keeps additionalProperties:false');
  log(['pharmacy_name', 'medicine_name', 'strength', 'form', 'availability', 'price_ngn', 'prescription_only', 'nafdac_number', 'pharmacy_phone', 'pharmacy_whatsapp'].every(k => k in props), 'schema keeps all 10 existing properties');
  log(props.pharmacy_address?.maxLength === 200 && props.last_updated?.maxLength === 40 && JSON.stringify(props.nafdac_status?.enum) === '["registered","not_found","ambiguous","expired"]', 'schema has 3 new optional properties as specified');
  log(JSON.stringify(iso.required) === '["pharmacy_name","medicine_name","availability"]', 'required list unchanged');

  const twoHoursAgo = new Date(Date.now() - 2 * 3600e3).toISOString();
  const fiveDaysAgo = new Date(Date.now() - 5 * 86400e3).toISOString();
  const LONG = '1 Sample Street (demo), Kano, beside the central market, opposite the old railway station gate, Kano State, Nigeria, near the big mosque';
  const MOCK = [
    { pharmacy_name: 'Full Pharmacy', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsule', availability: 'plenty', price_ngn: 2500, pharmacy_address: LONG, pharmacy_phone: '+234 000 000 0001', pharmacy_whatsapp: '+2340000000001', last_updated: twoHoursAgo, nafdac_status: 'registered' },
    { pharmacy_name: 'Partial Chemist', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsule', availability: 'few', price_ngn: 2800, pharmacy_address: '2 Sample Street (demo), Kano', last_updated: 'not-a-date' },
    { pharmacy_name: 'Bare Meds', medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsule', availability: 'unknown' },
    { pharmacy_name: 'Old Stock <img src=x onerror="window.__xss=1">', medicine_name: 'Amoxicillin', availability: 'plenty', price_ngn: 100, pharmacy_address: '<script>window.__xss=2</script> 5 "Quote" Road', pharmacy_whatsapp: 'n/a', last_updated: fiveDaysAgo },
    { pharmacy_name: 'Empty Strings', medicine_name: 'Amoxicillin', availability: 'plenty', price_ngn: 300, pharmacy_address: '', last_updated: '' },
  ];

  const ctx = await browser.newContext({ viewport: { width: 360, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(base); await page.waitForLoadState('load'); await page.waitForTimeout(3000);
  await page.evaluate((mock) => {
    window.__opened = [];
    window.open = (u) => { window.__opened.push(u); return null; };
    window.__nsweb = { engine: { runTurn: async () => {
      document.dispatchEvent(new CustomEvent('ml-show-results', { detail: { query: 'amoxicillin 500 mg', results: mock } }));
      return { text: '' };
    } } };
  }, MOCK);
  await page.fill('#search-input', 'amoxicillin');
  await page.click('#btn-search');
  await page.waitForSelector('.result-card:not(.result-card--skeleton)');

  const cards = await page.evaluate(() => [...document.querySelectorAll('#results-body > .result-card')].map(c => {
    const a = c.querySelector('.card-address');
    const b = c.querySelector('.btn-reserve');
    return {
      name: c.querySelector('.card-name').textContent,
      address: a?.textContent ?? null,
      addrStyle: a ? { ws: getComputedStyle(a).whiteSpace, to: getComputedStyle(a).textOverflow, ov: getComputedStyle(a).overflow, truncated: a.scrollWidth > a.clientWidth } : null,
      updated: c.querySelector('.card-updated')?.textContent ?? null,
      nafdac: [...c.querySelectorAll('.pill')].map(p => p.textContent.trim()).pop(),
      phone: b?.dataset.pharmacyPhone, wa: b?.dataset.pharmacyWhatsapp,
      html: c.innerHTML,
    };
  }));
  const by = n => cards.find(c => c.name.startsWith(n));
  const f = by('Full'), p = by('Partial'), bare = by('Bare'), old = by('Old'), es = by('Empty');
  log(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no horizontal page overflow with long address'); log(f.address === LONG && f.addrStyle.ws === 'nowrap' && f.addrStyle.to === 'ellipsis' && f.addrStyle.truncated, 'full address: one line, ellipsis, actually truncated at 360px');
  log(f.updated === 'Updated 2h ago', 'valid ISO -> "' + f.updated + '"');
  log(f.nafdac === 'Registration found', 'nafdac_status registered -> "' + f.nafdac + '"');
  log(f.phone === '+234 000 000 0001' && f.wa === '+2340000000001', 'Reserve attrs carry phone/whatsapp: ' + f.phone + ' | ' + f.wa);
  log(p.address === '2 Sample Street (demo), Kano' && p.updated === null, 'invalid date omitted (no Updated row), address shown');
  log(bare.address === null && bare.updated === null, 'no address/updated elements when absent');
  log(es.address === null && es.updated === null, 'empty-string address/date omitted');
  log(old.updated === 'Updated 5d ago', 'date 5 days old -> "' + old.updated + '"');
  const bodyText = await page.evaluate(() => document.getElementById('results-body').innerText);
  log(!/Invalid Date|NaN|undefined|null/.test(bodyText), 'no "Invalid Date" / "NaN" / "undefined" / "null" in rendered text');
  const xss = await page.evaluate(() => ({ flag: window.__xss, imgs: document.querySelectorAll('#results-body img, #results-body script').length }));
  log(!xss.flag && xss.imgs === 0 && old.address.includes('<script>') && old.name.includes('<img'), 'HTML in name and address rendered as text (flag=' + xss.flag + ', injected nodes=' + xss.imgs + ')');
  log(old.html.includes('&lt;script&gt;') && old.html.includes('&lt;img'), 'escaped in markup');

  // wa.me behavior
  async function confirmFor(name) {
    await page.evaluate(() => { window.__opened.length = 0; });
    await page.evaluate((n) => [...document.querySelectorAll('.btn-reserve')].find(b => b.dataset.pharmacyName.startsWith(n)).click(), name);
    await page.click('#btn-confirm-reservation');
    const r = await page.evaluate(() => ({ opened: [...window.__opened], hidden: document.getElementById('reservation-overlay').classList.contains('hidden') }));
    if (!r.hidden) await page.click('#btn-cancel-reservation');
    return r;
  }
  const r1 = await confirmFor('Full Pharmacy');
  log(r1.opened.length === 1 && r1.opened[0].startsWith('https://wa.me/2340000000001?text='), 'wa.me link uses digits only: ' + r1.opened[0]?.slice(0, 40));
  const r2 = await confirmFor('Old Stock');
  log(r2.opened && r2.opened.length === 0, 'WhatsApp "n/a" and no phone -> no wa.me link opened');
  const r3 = await confirmFor('Bare Meds');
  log(r3.opened.length === 0, 'no phone/WhatsApp at all -> no wa.me link opened');

  log(errors.length === 0, 'no page JS errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await ctx.close();
}

// ── Checker failure paths, wrong case, and HTML in nafdac_number ──────────────
// The engine stub below stands in for the whole agent turn. When the checker fails or is
// late, the coordinator still calls show_results, just without nafdac_status.
const BASE_ITEM = { medicine_name: 'Amoxicillin', strength: '500 mg', form: 'capsule', availability: 'plenty', price_ngn: 1500 };
const PILL_FOR = { registered: 'Registration found', not_found: 'Not found in register', ambiguous: 'Needs review', expired: 'Registration expired' };

async function runSearchWith(browser, { results, delayMs = 0, throwAfter = false }) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => { window.alert = () => { window.__xss = 'alert'; }; });
  await page.goto(base);
  await page.waitForLoadState('load');
  await page.waitForTimeout(2000);
  await page.evaluate(({ results, delayMs }) => {
    window.__nsweb = { engine: { runTurn: async () => {
      if (delayMs) await new Promise(r => setTimeout(r, delayMs));
      document.dispatchEvent(new CustomEvent('ml-show-results', { detail: { query: 'amoxicillin 500 mg', results } }));
      return { text: '' };
    } } };
  }, { results, delayMs });
  await page.fill('#search-input', 'amoxicillin 500 mg');
  await page.click('#btn-search');
  await page.waitForSelector('.result-card:not(.result-card--skeleton)', { timeout: 15000 });
  await page.waitForFunction(() => document.getElementById('btn-search').textContent.trim() === 'Search' && !document.getElementById('btn-search').disabled, null, { timeout: 15000 });
  const snap = await page.evaluate(() => ({
    pills: [...document.querySelectorAll('#results-body > .result-card')].map(c => [...c.querySelectorAll('.pill')].map(p => p.textContent.trim())),
    searchDone: document.getElementById('btn-search').textContent.trim() === 'Search' && !document.getElementById('btn-search').disabled,
    busy: document.getElementById('results-body').hasAttribute('aria-busy'),
    html: document.getElementById('results-body').innerHTML,
    text: document.getElementById('results-body').innerText,
    injected: document.querySelectorAll('#results-body img, #results-body script, #results-body b, #results-body svg:not(.pill-icon)').length,
    xss: window.__xss,
  }));
  await ctx.close();
  return { ...snap, errors };
}

async function suiteCheckerPaths(browser) {
  const two = [
    { pharmacy_name: 'Alpha Pharmacy', ...BASE_ITEM },
    { pharmacy_name: 'Beta Chemist', ...BASE_ITEM, availability: 'few', price_ngn: 900 },
  ];
  const allNotChecked = r => r.pills.length === 2 && r.pills.every(p => p.includes('Not checked') && !Object.values(PILL_FOR).some(l => p.includes(l)));

  // (1) checker fails: show_results arrives with no nafdac_status
  const r1 = await runSearchWith(browser, { results: two });
  log(allNotChecked(r1) && r1.searchDone && !r1.busy, 'checker fails (no nafdac_status): every card shows "Not checked" and the search completes. Pills: ' + JSON.stringify(r1.pills));
  log(r1.errors.length === 0, 'checker fails: no page JS errors' + (r1.errors.length ? ': ' + r1.errors.join(' | ') : ''));

  // (2) checker late: the engine only answers after 2.5 s, still without nafdac_status
  const t0 = Date.now();
  const r2 = await runSearchWith(browser, { results: two, delayMs: 2500 });
  log(allNotChecked(r2) && r2.searchDone && !r2.busy, `checker late (results after ${Date.now() - t0 >= 2500 ? '>=2.5' : '<2.5'} s, no nafdac_status): every card shows "Not checked" and the search completes`);

  // (3a) wrong case through the real show_results schema (what the engine would enforce)
  const registered = [];
  const mod = await import(pathToFileURL(path.join(ROOT, 'site-actions.js')).href);
  const actions = await import(pathToFileURL(path.join(ROOT, 'runtime/actions.js')).href);
  mod.registerActions({ register: a => registered.push(a) });
  const schema = registered.find(a => a.name === 'show_results').inputSchema;
  let schemaMsg = null;
  try { actions.validateData(schema, { query: 'q', results: [{ pharmacy_name: 'P', medicine_name: 'M', availability: 'plenty', nafdac_status: 'Registered' }] }); } catch (e) { schemaMsg = e.message; }
  log(schemaMsg !== null, 'nafdac_status "Registered" (wrong case) is REJECTED by the show_results schema enum, so the call fails before any card is drawn. Validator message: ' + schemaMsg);
  let lowerOk = true;
  try { actions.validateData(schema, { query: 'q', results: [{ pharmacy_name: 'P', medicine_name: 'M', availability: 'plenty', nafdac_status: 'registered' }] }); } catch { lowerOk = false; }
  log(lowerOk, 'nafdac_status "registered" (lower case) is accepted by the same schema');
  // (3b) if the event is dispatched anyway (bypassing validation), what the user sees
  const r3 = await runSearchWith(browser, { results: [{ pharmacy_name: 'Alpha Pharmacy', ...BASE_ITEM, nafdac_status: 'Registered' }] });
  out.push('   wrong case "Registered" dispatched past the schema: user sees pills ' + JSON.stringify(r3.pills[0]));
  log(r3.pills.length === 1 && r3.pills[0].includes('Not checked') && !r3.pills[0].includes('Registration found'), 'wrong case "Registered" that reaches the page shows "Not checked", never "Registration found"');

  // the four allowed pills for the four statuses
  const four = ['registered', 'not_found', 'ambiguous', 'expired'].map((s, i) => ({ pharmacy_name: 'Pharm ' + 'ABCD'[i], ...BASE_ITEM, nafdac_status: s }));
  const r4 = await runSearchWith(browser, { results: four });
  const byName = {};
  const names = await (async () => r4.html.match(/card-name">([^<]*)</g).map(m => m.slice(11, -1)))();
  names.forEach((n, i) => { byName[n] = r4.pills[i]; });
  for (const [i, s] of ['registered', 'not_found', 'ambiguous', 'expired'].entries()) {
    const pills = byName['Pharm ' + 'ABCD'[i]] || [];
    log(pills.includes(PILL_FOR[s]) && !pills.includes('Not checked'), `nafdac_status "${s}" -> pill "${PILL_FOR[s]}" (got ${JSON.stringify(pills)})`);
  }

  // (4) HTML in nafdac_number is not rendered or run
  const payload = '<img src=x onerror="window.__xss=1"><script>window.__xss=2</script><b>BOLD</b>';
  const r5 = await runSearchWith(browser, { results: [{ pharmacy_name: 'Alpha Pharmacy', ...BASE_ITEM, nafdac_number: payload }] });
  log(!r5.xss && r5.injected === 0 && !r5.html.includes('<b>BOLD') && !r5.html.includes('onerror'), `HTML in nafdac_number is not run or rendered raw (flag=${r5.xss}, injected nodes=${r5.injected})`);
  log(r5.pills.length === 1 && r5.pills[0].includes('Not checked'), 'HTML in nafdac_number does not change the status pill (still "Not checked")');
}

// ── Main ──────────────────────────────────────────────────────────────────────
const browser = await chromium.launch({ executablePath: chromePath });
try {
  await suiteLayout(browser);
  await suiteDetails(browser);
  await suiteCheckerPaths(browser);
} catch (e) {
  failures++;
  out.push('FAIL  [mocked] suite crashed: ' + (e && e.stack || e));
} finally {
  await browser.close();
  server.close();
}
console.log(out.join('\n'));
console.log(`\n[mocked] browser suite: ${failures === 0 ? 'ALL PASSED' : failures + ' FAILED'}`);
process.exit(failures === 0 ? 0 : 1);
