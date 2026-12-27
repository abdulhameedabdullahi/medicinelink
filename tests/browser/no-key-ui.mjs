// Live check: no visitor-facing page shows API/key/model/provider wording or controls.
// Also checks judges.html "Delete saved keys", and that a failed model call in a
// pharmacy/checker chat shows only the plain busy message.
// Needs dev-server.mjs running. Usage: node tests/browser/no-key-ui.mjs [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] || 'audit/no-key-ui');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync(OUT, { recursive: true });

const PAGES = [
  'http://localhost:8000/', 'http://localhost:8000/about.html', 'http://localhost:8000/map.html',
  'http://localhost:8000/detail.html', 'http://localhost:8000/404.html',
  'http://localhost:8001/', 'http://localhost:8001/onboarding.html', 'http://localhost:8001/update-stock.html',
  'http://localhost:8002/', 'http://localhost:8003/', 'http://localhost:8004/', 'http://localhost:8006/',
];
const BAD = /\b(api|api key|keys?|byok|openrouter|otari|providers?|models?|router|llm|developer)\b/i;
const BUSY = 'MedicineLink is very busy right now. Please try again in a few minutes.';

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
// Every model route is down: the router does not resolve and providers are refused.
await context.route('**/*', (route) => {
  const u = new URL(route.request().url());
  if (['localhost', '127.0.0.1'].includes(u.hostname) || u.hostname.endsWith('openstreetmap.org')) return route.continue();
  return route.abort('connectionrefused');
});
let failures = 0;
const page = await context.newPage();

for (const url of PAGES) {
  await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.body.innerText);
  const hits = text.split('\n').filter((l) => /\b(api|api key|keys?|byok|openrouter|otari|providers?|models?|router|llm|developer)\b/i.test(l));
  const controls = await page.evaluate(() => [...document.querySelectorAll('input[type=password], #btn-settings, #btn-own-key, #settings-overlay, .ns-settings, .ns-llmbadge, .ns-devtoggle')]
    .filter((e) => e.offsetParent !== null || e.getClientRects().length).map((e) => e.id || e.className));
  const name = url.replace(/^http:\/\/localhost:/, '').replace(/[^\w]+/g, '_');
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  const ok = !hits.length && !controls.length;
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${url}${hits.length ? `  text: ${JSON.stringify(hits)}` : ''}${controls.length ? `  controls: ${controls}` : ''}`);
}

// A chat message on the checker while every model route is down.
await page.goto('http://localhost:8004/', { waitUntil: 'networkidle' });
await page.waitForSelector('#ns-input', { timeout: 20000 });
await page.fill('#ns-input', 'Is Amlodipine 5 mg on the register?');
await page.press('#ns-input', 'Enter');
await page.waitForTimeout(8000);
const bubbles = await page.$$eval('#ns-msgs .ns-msg.bot', (els) => els.map((e) => e.innerText.trim()));
const last = bubbles[bubbles.length - 1] || '';
const chatOk = !bubbles.some((b) => BAD.test(b) && b !== BUSY);
await page.screenshot({ path: path.join(OUT, 'checker-chat-down.png'), fullPage: true });
if (!chatOk) failures++;
console.log(`${chatOk ? 'PASS' : 'FAIL'}  checker chat, all routes down → last bot message: ${JSON.stringify(last)}`);

// judges.html: save then delete.
await page.goto('http://localhost:8000/judges.html');
const robots = await page.getAttribute('meta[name=robots]', 'content');
await page.selectOption('#preset', 'openai');
await page.fill('#key', 'sk-test-DELETE-ME');
await page.evaluate(() => { localStorage.setItem('nsweb-byok-profiles-v1', '{"x":"sk-test-DELETE-ME"}'); });
await page.click('#btn-save');
await page.waitForURL('http://localhost:8000/');
await page.goto('http://localhost:8000/judges.html');
const before = await page.textContent('#status');
await page.click('#btn-delete');
const after = await page.textContent('#status');
const left = await page.evaluate(() => JSON.stringify({ ...localStorage }).includes('DELETE-ME') || JSON.stringify({ ...sessionStorage }).includes('DELETE-ME'));
const delOk = robots.includes('noindex') && /ending E-ME/.test(before) && /No key saved/.test(after) && !left;
if (!delOk) failures++;
console.log(`${delOk ? 'PASS' : 'FAIL'}  judges.html robots="${robots}"; before: "${before}"; after delete: "${after}"; key left in storage: ${left}`);

// Not linked from any visitor page.
let linked = [];
for (const url of PAGES) {
  await page.goto(url).catch(() => {});
  if (await page.$('a[href*="judges"]')) linked.push(url);
}
if (linked.length) failures++;
console.log(`${linked.length ? 'FAIL' : 'PASS'}  judges.html linked from: ${linked.length ? linked : 'nowhere'}`);

await browser.close();
console.log(failures ? `\n${failures} FAIL` : '\nALL PASS');
process.exit(failures ? 1 : 0);
