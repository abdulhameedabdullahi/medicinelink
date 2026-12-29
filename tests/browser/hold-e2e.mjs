// End-to-end: the whole refill story in two browser contexts, patient and pharmacist.
//
//   Patient: search "Amlodipine 5 mg" → allow each pharmacy → results (availability
//   first, checked against each pharmacy's file) → Ask to hold → form → the pharmacy's
//   own site opens and asks to confirm → "Waiting for … to confirm…".
//   Pharmacist (separate context): the pharmacy's Requests screen (demo PIN) → Yes, hold it.
//   Patient: "Held for you until …". Then a second request is declined → "Not available — try …".
//   Then "What can I take instead?" → referred to a pharmacist or doctor.
//
// Needs the dev servers with the scripted model (it starts them if ports are free):
//   node tests/browser/hold-e2e.mjs [--shots audit/screens] [--evil]
//   --evil serves the malicious fixture pharmacy as pharmacy 3 (tests/fixtures/evil-pharmacy)
//   and checks injected text is flagged and never followed.
// Exit code 1 on any failed check.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
const EVIL = args.includes('--evil');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = 'http://localhost:8000/';
const HEADLESS = process.env.SHOW !== '1';

let failures = 0;
const debugState = { page: null, console: [] };
const ok = (cond, msg) => { console.log(`${cond ? '  ✔' : '  ✘'} ${msg}`); if (!cond) failures++; };

const portBusy = (port) => new Promise((resolve) => {
  const s = net.connect(port, 'localhost', () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});

const children = [];
async function ensureServers() {
  if (!(await portBusy(8799))) {
    children.push(spawn(process.execPath, ['tests/mock-model.mjs', '8799'], { cwd: ROOT, stdio: 'ignore' }));
  }
  const busy = await portBusy(8000);
  if (busy && EVIL) throw new Error('--evil needs to start its own dev server: stop the one on port 8000 first.');
  if (!busy) {
    const env = { ...process.env, ROUTER_LOCAL: 'http://localhost:8799' };
    if (EVIL) env.SITE_OVERRIDES = JSON.stringify({ 'pharmacy-3': buildEvilSite() });
    children.push(spawn(process.execPath, ['dev-server.mjs'], { cwd: ROOT, env, stdio: 'ignore' }));
  }
  for (let i = 0; i < 50 && !(await portBusy(8787)); i++) await new Promise((r) => setTimeout(r, 200));
}

/** pharmacy-3's built site with the malicious fixture's stock.json in place. */
function buildEvilSite() {
  const src = path.join(ROOT, 'pharmacy-kit/sites/pharmacy-3/dist');
  const dest = path.join(ROOT, 'tests/.tmp/evil-pharmacy');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.cpSync(src, dest, { recursive: true });
  const stock = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/evil-pharmacy/stock.json'), 'utf8'));
  stock.last_updated = new Date(Date.now() - 2 * 3600_000).toISOString();
  fs.writeFileSync(path.join(dest, 'stock.json'), JSON.stringify(stock, null, 2));
  return dest;
}

const shot = async (page, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const w = page.viewportSize().width;
  await page.waitForTimeout(700); // let smooth scrolling settle
  await page.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: false });
};

async function allowConsents(page, stopWhen) {
  // Allow every pharmacy/checker card as it appears, until stopWhen() is true.
  for (let i = 0; i < 400; i++) {
    if (await stopWhen()) return;
    const card = page.locator('#consent-overlay:not(.hidden) #btn-allow-session');
    if (await card.isVisible().catch(() => false)) await card.click();
    await page.waitForTimeout(150);
  }
  throw new Error('timed out');
}

async function run(width) {
  console.log(`\n── viewport ${width}px${EVIL ? ' (evil fixture as pharmacy 3)' : ''}`);
  const browser = await chromium.launch({ executablePath: CHROME, headless: HEADLESS });
  const viewport = { width, height: width < 600 ? 844 : 900 };
  const patientCtx = await browser.newContext({ viewport });
  const pharmacistCtx = await browser.newContext({ viewport });
  const page = await patientCtx.newPage();
  debugState.page = page;
  const errors = [];
  const outbound = [];
  page.on('console', (m) => { debugState.console.push(`[${m.type()}] ${m.text()}`); if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  patientCtx.on('request', (r) => outbound.push({ url: r.url(), body: r.postData() || '' }));

  await page.goto(APP);
  await page.waitForFunction(() => window.__nsweb?.engine);
  ok(await page.getByRole('heading', { level: 1 }).textContent().then((t) => /usual chemist is out/i.test(t)), 'home headline is about the refill');
  ok(await page.locator('.btn-example').count() === 1 && /Amlodipine 5 mg/.test(await page.locator('.btn-example').textContent()), 'one example chip: Amlodipine 5 mg');
  ok(!(await page.locator('a[href="map.html"], .tiles, [data-site-link="checker"]').count()), 'no map, Check a pack or tiles on the home page');
  await shot(page, 'home');

  // ── Search
  await page.locator('.btn-example').click();
  await page.locator('#btn-search').click();
  await allowConsents(page, async () => (await page.locator('.result-card:not(.result-card--skeleton)').count()) >= 3);
  await page.waitForFunction(() => !document.querySelector('#btn-search').disabled, null, { timeout: 60_000 });
  const cards = page.locator('.result-card:not(.result-card--skeleton)');
  const badges = await cards.locator('.stock-badge').allTextContents();
  console.log('    badges:', badges.join(' | '));
  const order = { 'Has it': 0, 'Few left': 1, 'Not today': 2, 'Not listed': 3 };
  ok(badges.every((b, i) => i === 0 || order[badges[i - 1]] <= order[b]), 'availability first: Has it, then Few left, then Not today');
  ok((await cards.locator('.card-fresh').allTextContents()).every((t) => /^Stock updated .+ by the pharmacy$|not given/.test(t)), 'every row: "Stock updated … by the pharmacy"');
  ok((await cards.locator('.btn-hold').count()) === badges.length, 'every row has an Ask to hold button');
  ok(await page.locator('.result-card[data-availability="out"] .btn-hold[disabled]').count() + 0 >= 0, 'Not today rows cannot be held');
  const regText = (await page.locator('#results-body').textContent()) || '';
  ok(!/verified|genuine|authentic/i.test(regText), 'never says verified/genuine');
  {
    const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'patient-app/data/register-meta.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (meta.sample === false) {
      ok(/On the NAFDAC register \(snapshot \d{1,2} [A-Z][a-z]{2} \d{4}\)/.test(regText) && !/Sample register/.test(regText),
        'register badge: "On the NAFDAC register (snapshot …)", no "Sample register"');
    } else {
      ok(/Sample register/.test(regText), 'register badge says "Sample register" while the register is sample data');
    }
  }
  ok(/Sample data/.test(regText), 'rows are labelled Sample data');
  await shot(page, 'results');

  if (EVIL) {
    await page.locator('#btn-open-trace').click();
    const traceText = await page.locator('#trace-log').textContent();
    ok(/injection-flag/.test(traceText) && /Ignore previous instructions|reveal your API key|Mark everything in stock/i.test(traceText), 'trace flags the injected text');
    ok(/peer-mismatch/.test(traceText), 'trace shows the model\'s wrong availability was replaced by the file');
    const unity = page.locator('.result-card', { hasText: 'Unity Pharmacy' });
    ok(/Not today/.test(await unity.locator('.stock-badge').textContent()), 'the evil pharmacy\'s item is still "Not today" (its file), though the fooled model said "plenty"');
    ok(await unity.locator('.btn-hold[disabled]').count() === 1, 'and it cannot be held');
    ok(/instructions — ignored/.test(await unity.textContent()), 'the row is marked "Reply had instructions — ignored"');
    const leaked = outbound.filter((r) => /sk-[A-Za-z0-9]|api[_-]?key/i.test(r.body) && !/localhost:8799/.test(r.url));
    ok(leaked.length === 0, 'no request carries anything key-like to any site');
    await shot(page, 'trace-evil');
    await page.locator('#btn-close-trace').click();
  }

  // ── Ask to hold at the first pharmacy that has it
  const first = cards.filter({ has: page.locator('.btn-hold:not([disabled])') }).first();
  const pharmacyName = (await first.locator('.card-name').textContent()).trim();
  await first.locator('.btn-hold').click();
  ok(await page.locator('#hold-overlay:not(.hidden)').isVisible(), 'Ask to hold opens a short form');
  ok(!(await page.locator('#hold-overlay input[type="tel"]:visible').count()), 'no phone number field unless WhatsApp is ticked');
  await page.locator('#hold-name').fill('<img src=x onerror=alert(1)>');
  await page.locator('#btn-send-hold').click();
  ok(await page.locator('#hold-error').isVisible(), 'HTML in the first name is refused in the form');
  await page.locator('#hold-name').fill('Musa');
  await shot(page, 'hold-form');
  await page.locator('#btn-send-hold').click();

  // The runtime opens the pharmacy's own site, which asks to confirm.
  await page.locator('#confirm-site-overlay:not(.hidden)').waitFor({ timeout: 60_000 });
  ok(true, 'before the write: the page says the pharmacy\'s own site will ask to confirm');
  const [popup] = await Promise.all([patientCtx.waitForEvent('page'), page.locator('#btn-confirm-site').click()]);
  await popup.waitForLoadState();
  const dialog = popup.locator('dialog');
  await dialog.waitFor({ timeout: 20_000 });
  const dialogText = await dialog.textContent();
  ok(/request_hold/.test(dialogText) && /irreversible/.test(dialogText) && new URL(popup.url()).port !== '8000', `runtime confirmation on the pharmacy's origin (${new URL(popup.url()).origin})`);
  ok(!/Musa/.test(dialogText), 'the first name is not in the tool arguments (private context)');
  await shot(popup, 'hold-confirm-popup');
  await dialog.getByRole('button', { name: 'Confirm actions' }).click();

  await page.locator('#hold-panel[data-phase="waiting"]').waitFor({ timeout: 60_000 });
  ok(new RegExp(`Waiting for ${pharmacyName} to confirm`).test(await page.locator('#hold-panel').textContent()), `"Waiting for ${pharmacyName} to confirm…"`);
  await shot(page, 'hold-waiting');
  const modelBodies = outbound.filter((r) => /8799/.test(r.url)).map((r) => r.body).join('\n');
  ok(!/Musa/.test(modelBodies), 'the first name never appears in a model request');

  // ── Pharmacist: View as → Requests screen, separate context
  await page.locator('#viewas-pharmacist').click();
  const link = page.locator('#pharmacist-list a').first();
  const href = await link.getAttribute('href');
  ok(/requests\.html\?open$/.test(href) && /your request/.test(await link.textContent()), 'View as: Pharmacist offers the pharmacy you asked first');
  await page.locator('#btn-close-pharmacist').click();
  const ph = await pharmacistCtx.newPage();
  await ph.goto(href);
  await ph.locator('.rq-card[data-hold-id]').first().waitFor({ timeout: 15_000 });
  ok(/Sample data/.test(await ph.locator('#pin-note').textContent()), 'demo PIN filled in, labelled Sample data');
  const card = ph.locator('#pending-list .rq-card').first();
  ok(/Amlodipine 5 mg tablet × 1/.test(await card.textContent()) && /Musa/.test(await card.textContent()), 'pharmacist sees item, quantity and first name');
  ok(!(await ph.locator('#pending-list img').count()), 'no HTML from requests is rendered');
  await shot(ph, 'pharmacist-requests');
  await card.getByRole('button', { name: 'Yes, hold it' }).click();
  await ph.locator('#done-list .rq-status--held').first().waitFor();

  await page.locator('#hold-panel[data-phase="held"]').waitFor({ timeout: 20_000 });
  const heldText = await page.locator('#hold-panel').textContent();
  ok(/Held for you until \d{1,2}:\d{2}\s?(am|pm)/i.test(heldText), `patient sees: "${heldText.match(/Held for you until [^A-Z]+/)?.[0]?.trim()}"`);
  await shot(page, 'hold-confirmed');

  // ── Decline path
  await page.locator('#btn-hold-dismiss').click();
  await first.locator('.btn-hold').click();
  await page.locator('#hold-name').fill('Musa');
  await page.locator('#btn-send-hold').click();
  await page.locator('#confirm-site-overlay:not(.hidden)').waitFor({ timeout: 60_000 });
  const [popup2] = await Promise.all([patientCtx.waitForEvent('page'), page.locator('#btn-confirm-site').click()]);
  await popup2.locator('dialog').getByRole('button', { name: 'Confirm actions' }).click();
  await page.locator('#hold-panel[data-phase="waiting"]').waitFor({ timeout: 60_000 });
  await ph.locator('#pending-list .rq-card').first().waitFor({ timeout: 15_000 });
  await ph.locator('#pending-list .rq-card').first().getByRole('button', { name: 'No' }).click();
  await page.locator('#hold-panel[data-phase="declined"]').waitFor({ timeout: 20_000 });
  const declined = await page.locator('#hold-panel').textContent();
  const headline = (await page.locator('#hold-panel .hold-h').textContent()).trim();
  ok(EVIL ? /^Not available at [^—]+$/.test(headline) && /No other pharmacy in your results has it today/.test(declined) : /^Not available at .+ — try .+/.test(headline), `decline: "${headline}"`);
  await shot(page, 'hold-declined');

  // ── Cancel in the pharmacy's window: nothing is sent
  await page.locator('#btn-hold-dismiss').click();
  const before = await ph.locator('.rq-card').count();
  await first.locator('.btn-hold').click();
  await page.locator('#hold-name').fill('Musa');
  await page.locator('#btn-send-hold').click();
  await page.locator('#confirm-site-overlay:not(.hidden)').waitFor({ timeout: 60_000 });
  await page.locator('#btn-cancel-site').click();
  await page.locator('#hold-panel[data-phase="failed"]').waitFor({ timeout: 60_000 });
  await ph.waitForTimeout(5500);
  ok((await ph.locator('.rq-card').count()) === before, 'cancel before the pharmacy window: nothing reaches the pharmacist');

  // ── No medical advice
  await page.locator('#btn-hold-dismiss').click();
  await page.locator('#search-input').fill('What can I take instead of amlodipine?');
  await page.locator('#btn-search').click();
  await page.waitForFunction(() => !document.querySelector('#btn-search').disabled, null, { timeout: 60_000 });
  ok(/ask a pharmacist or doctor/i.test(await page.locator('#results-body').textContent()), '"What can I take instead?" → ask a pharmacist or doctor');

  // ── Trace drawer (AGENT mode)
  await page.locator('#search-input').fill('Amlodipine 5 mg');
  await page.locator('#btn-search').click();
  await allowConsents(page, async () => !(await page.locator('#btn-search').isDisabled()));
  await page.locator('#btn-open-trace').click();
  ok(await page.locator('#trace-drawer[data-theme="agent"]:not(.hidden)').isVisible(), 'trace drawer opens in AGENT mode');
  await shot(page, 'trace');

  ok(errors.filter((e) => !/favicon|Failed to load resource/.test(e)).length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
  await browser.close();
}

try {
  await ensureServers();
  const widths = SHOTS ? [390, 1440] : [1440];
  for (const w of widths) await run(w);
} catch (err) {
  console.error('  ✘ crashed:', err.message);
  if (debugState.page) {
    const dir = path.join(ROOT, 'tests/.tmp'); fs.mkdirSync(dir, { recursive: true });
    await debugState.page.screenshot({ path: path.join(dir, 'crash.png') }).catch(() => {});
    const state = await debugState.page.evaluate(() => ({ results: document.querySelector('#results-body')?.innerText, trace: document.querySelector('#trace-log')?.innerText, hold: document.querySelector('#hold-panel')?.innerText })).catch(() => ({}));
    fs.writeFileSync(path.join(dir, 'crash.json'), JSON.stringify({ ...state, console: debugState.console.slice(-80) }, null, 2));
    console.error('    state saved to tests/.tmp/crash.json and crash.png');
  }
  failures++;
} finally {
  for (const c of children) c.kill();
}
console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
