// D4 screenshots the hold e2e does not take: place picker, My listing, How it works,
// the pharmacy chat answering "How many medicines do you have?", and the update-stock
// preview after an upload. 390 px and 1440 px.
//
//   node tests/browser/screens.mjs [--out audit/screens]
//
// Starts the scripted model and the dev servers itself (ports 8000–8014, 8787, 8799 free).
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const OUT = path.resolve(ROOT, args.includes('--out') ? args[args.indexOf('--out') + 1] : 'audit/screens');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PHARMACY = 'http://localhost:8012/fatimas-chemist/';

const portBusy = (port) => new Promise((resolve) => {
  const s = net.connect(port, 'localhost', () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});
const children = [];
if (await portBusy(8000)) { console.error('Port 8000 is in use: stop the dev server first.'); process.exit(2); }
if (!(await portBusy(8799))) children.push(spawn(process.execPath, ['tests/mock-model.mjs', '8799'], { cwd: ROOT, stdio: 'ignore' }));
children.push(spawn(process.execPath, ['dev-server.mjs'], { cwd: ROOT, env: { ...process.env, ROUTER_LOCAL: 'http://localhost:8799' }, stdio: 'ignore' }));
for (let i = 0; i < 60 && !(await portBusy(8787)); i++) await new Promise((r) => setTimeout(r, 200));

fs.mkdirSync(OUT, { recursive: true });
const taken = [];
const shot = async (page, name, opts = {}) => {
  const w = page.viewportSize().width;
  await page.waitForTimeout(600);
  const file = path.join(OUT, `${name}-${w}.png`);
  await page.screenshot({ path: file, ...opts });
  taken.push(path.relative(ROOT, file));
};

const browser = await chromium.launch({ executablePath: CHROME });
let failures = 0;
try {
  for (const width of [390, 1440]) {
    const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => { failures++; console.log(`  page error (${width}): ${e.message}`); });

    // Home, first visit (intro under the search)
    await page.goto('http://localhost:8000/');
    await page.waitForFunction(() => window.__nsweb?.engine);
    await shot(page, 'home-first-visit');
    await shot(page, 'home-first-visit-full', { fullPage: true });
    await page.locator('#btn-intro-skip').click();
    await page.locator('#btn-hint-close').click().catch(() => {});

    // Place picker
    await page.locator('[data-place="lagos"]').click();
    await page.locator('.place-picker').scrollIntoViewIfNeeded();
    await shot(page, 'place-picker');
    await page.locator('#btn-location').click();
    await shot(page, 'place-picker-sheet');
    await page.keyboard.press('Escape');
    await page.locator('[data-place="kano"]').click().catch(() => {});

    // How it works
    await page.goto('http://localhost:8000/about.html');
    await shot(page, 'how-it-works');
    await shot(page, 'how-it-works-full', { fullPage: true });

    // Pharmacy chat: "How many medicines do you have?"
    await page.goto(PHARMACY);
    await page.locator('#chat-input').fill('How many medicines do you have?');
    await page.locator('#chat-send').click();
    await page.waitForFunction(() => /We list \d+ medicines/.test(document.getElementById('chat-log')?.textContent || ''), null, { timeout: 90_000 });
    await page.locator('#chat').scrollIntoViewIfNeeded();
    await shot(page, 'pharmacy-chat-summary');
    await page.locator('#chat-input').fill('Do you have paracetamool?');
    await page.locator('#chat-send').click();
    await page.waitForFunction(() => /Showing results for Paracetamol/.test(document.getElementById('chat-log')?.textContent || ''), null, { timeout: 90_000 });
    await page.waitForTimeout(500);
    await shot(page, 'pharmacy-chat-cards');

    // Pharmacist dashboard: Update stock (upload + preview), My listing
    await page.goto(`${PHARMACY}dashboard.html`);
    await page.locator('#tab-requests[aria-selected="true"]').waitFor();
    await page.waitForFunction(() => document.getElementById('pin-form')?.hidden);
    await page.locator('#tab-stock').click();
    // Fatima's own source file (sample data), as a pharmacist would upload it.
    const csv = path.join(ROOT, 'pharmacy-kit/places/kano/fatimas-chemist/stock.csv');
    await page.setInputFiles('#stock-file', csv);
    await page.waitForFunction(() => /ready to publish/.test(document.body.textContent), null, { timeout: 15_000 });
    await page.getByText(/ready to publish/).first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await shot(page, 'pharmacist-upload-preview');
    await shot(page, 'pharmacist-upload-preview-full', { fullPage: true });
    await page.locator('#tab-listing').click();
    await shot(page, 'pharmacist-my-listing');
    await shot(page, 'pharmacist-my-listing-full', { fullPage: true });
    await ctx.close();
  }
} catch (err) {
  failures++;
  console.error(`  crashed: ${err.message.split('\n')[0]}`);
} finally {
  await browser.close();
  children.forEach((c) => c.kill());
}
console.log(taken.map((t) => `  ${t}`).join('\n'));
console.log(failures ? `\n${failures} problem(s)` : `\n${taken.length} screenshots`);
process.exit(failures ? 1 : 0);
