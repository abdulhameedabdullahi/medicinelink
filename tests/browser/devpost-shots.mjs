// Devpost screenshots, 1600x1000, of the real local sites (dev-server.mjs) with the
// scripted test model (tests/mock-model.mjs) standing in for the router's model.
// Everything on screen comes from the sites' own files: stock, register, hold service.
//
//   node tests/browser/devpost-shots.mjs [--out audit/devpost]
//
// Ports 8000-8014, 8787 and 8799 must be free: it starts its own servers.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const OUT = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'audit/devpost');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const VIEWPORT = { width: 1600, height: 1000 };

const portBusy = (port) => new Promise((resolve) => {
  const s = net.connect(port, 'localhost', () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});

const children = [];
async function startServers() {
  for (const p of [8000, 8004, 8012, 8787, 8799]) {
    if (await portBusy(p)) throw new Error(`Port ${p} is in use. Stop the running dev server first: this script starts its own.`);
  }
  children.push(spawn(process.execPath, ['tests/mock-model.mjs', '8799'], { cwd: ROOT, stdio: 'ignore' }));
  children.push(spawn(process.execPath, ['dev-server.mjs'], { cwd: ROOT, env: { ...process.env, ROUTER_LOCAL: 'http://localhost:8799' }, stdio: 'ignore' }));
  for (let i = 0; i < 100 && !(await portBusy(8787)); i++) await new Promise((r) => setTimeout(r, 200));
}

const taken = [];
async function shot(page, file, { scrollTo } = {}) {
  // The one-time "Pharmacists: switch here" hint would repeat in every shot.
  for (const id of ['#btn-hint-close', '#viewas-hint-close']) {
    const b = page.locator(`${id}:visible`);
    if (await b.count()) await b.click();
  }
  if (scrollTo === 'top') await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  else if (scrollTo) {
    // Below the sticky header, with a little room above.
    await page.locator(scrollTo).first().evaluate((el) => {
      const header = document.querySelector('header');
      const offset = (header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0) + 24;
      window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: 'instant' });
    });
  }
  await page.waitForTimeout(800); // smooth scrolling and fonts settle
  const p = path.join(OUT, file);
  await page.screenshot({ path: p, fullPage: false });
  taken.push(file);
  console.log(`  saved ${path.relative(ROOT, p)}`);
}

async function allowConsents(page, stopWhen) {
  for (let i = 0; i < 800; i++) {
    if (await stopWhen()) return;
    const card = page.locator('#consent-overlay:not(.hidden) #btn-allow-session');
    if (await card.isVisible().catch(() => false)) await card.click();
    await page.waitForTimeout(150);
  }
  throw new Error('timed out waiting for the search');
}

async function run() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: CHROME, headless: process.env.SHOW !== '1' });
  const patient = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const pharmacist = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  try {
    const page = await patient.newPage();
    await page.goto('http://localhost:8000/');
    await page.waitForFunction(() => window.__nsweb?.engine);

    // 01: home, CARE mode, Kano picked, first-visit guide skipped.
    await page.locator('#btn-intro-skip').click();
    await page.locator('[data-place="kano"]').click();
    await shot(page, '01-search.png', { scrollTo: 'top' });

    // 02: Amlodipine 5 mg across the five pharmacies in Kano.
    await page.locator('.btn-example').first().click();
    await allowConsents(page, async () => (await page.locator('.result-card:not(.result-card--skeleton)').count()) >= 5
      && !(await page.locator('#btn-search').isDisabled()));
    await shot(page, '02-results.png', { scrollTo: '#results-heading' });

    // 07 (taken now, while this search's trace is fresh): AGENT mode trace with consent and partner calls.
    await page.locator('#btn-open-trace').click();
    await page.locator('#trace-drawer[data-theme="agent"]:not(.hidden)').waitFor();
    await shot(page, '07-agent-trace.png');
    await page.locator('#btn-close-trace').click();

    // 04: ask to hold at the first pharmacy that has it; request sent, waiting for the pharmacist.
    const first = page.locator('.result-card:not(.result-card--skeleton)').filter({ has: page.locator('.btn-hold:not([disabled])') }).first();
    await first.locator('.btn-hold').click();
    await page.locator('#hold-name').fill('Musa');
    await page.locator('#btn-send-hold').click();
    await page.locator('#confirm-site-overlay:not(.hidden)').waitFor({ timeout: 60_000 });
    const [popup] = await Promise.all([patient.waitForEvent('page'), page.locator('#btn-confirm-site').click()]);
    await popup.locator('dialog').getByRole('button', { name: 'Confirm actions' }).click();
    await page.locator('#hold-panel[data-phase="waiting"]').waitFor({ timeout: 60_000 });
    await shot(page, '04-hold-sent.png', { scrollTo: '#hold-panel' });

    // 05: the pharmacist says Yes on the Requests screen; the patient sees "Held for you until ...".
    await page.locator('#viewas-pharmacist').click();
    const href = await page.locator('#pharmacist-list a').first().getAttribute('href');
    await page.locator('#btn-close-pharmacist').click();
    const ph = await pharmacist.newPage();
    await ph.goto(href);
    const card = ph.locator('#pending-list .rq-card').first();
    await card.waitFor({ timeout: 15_000 });
    await card.getByRole('button', { name: 'Yes, hold it' }).click();
    await page.locator('#hold-panel[data-phase="held"]').waitFor({ timeout: 20_000 });
    await shot(page, '05-held.png', { scrollTo: '#hold-panel' });

    // 08: asked for a substitute, MedicineLink refers the visitor to a pharmacist or doctor.
    await page.locator('#btn-hold-dismiss').click();
    await page.locator('#search-input').fill('What can I take instead of amlodipine?');
    await page.locator('#btn-search').click();
    await page.waitForFunction(() => !document.querySelector('#btn-search').disabled, null, { timeout: 60_000 });
    await page.waitForFunction(() => /ask a pharmacist or doctor/i.test(document.querySelector('#results-body')?.textContent || ''));
    await shot(page, '08-no-substitutes.png', { scrollTo: '#search-input' });

    // 03: the pharmacy's own page (the card's Details link), with "(demo)" and its answer.
    const site = await pharmacist.newPage();
    await site.goto('http://localhost:8012/fatimas-chemist/');
    await site.locator('#chat-input').fill('Do you have amlodipine 5 mg?');
    await site.locator('#chat-input').press('Enter');
    await site.waitForFunction(() => document.querySelectorAll('#chat-log .chat-card').length > 0, null, { timeout: 60_000 });
    await shot(site, '03-pharmacy-detail.png');

    // 06: the NAFDAC register checker's result for the number on Fatima's Amlodipine 5 mg (shot 03).
    const checker = await pharmacist.newPage();
    await checker.goto('http://localhost:8004/');
    await checker.locator('#check-input').fill('A11-100718');
    await checker.locator('#check-input').press('Enter');
    await checker.locator('#result-section:not(.hidden)').waitFor({ timeout: 15_000 });
    await shot(checker, '06-nafdac-check.png');
  } finally {
    await browser.close();
  }
}

try {
  await startServers();
  await run();
  console.log(`\n${taken.length} screenshots in ${path.relative(ROOT, OUT)}/`);
} catch (err) {
  console.error('  failed:', err.message);
  process.exitCode = 1;
} finally {
  for (const c of children) c.kill();
}
