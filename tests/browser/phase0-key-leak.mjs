// Phase 0 live check: a visitor's BYOK key must reach ONLY the provider host.
//
// Drives the real patient app (dev servers on 8000-8006) in Chrome:
//   1. Developer settings: provider OpenRouter, key = SENTINEL, Test connection, Save.
//   2. Search "Amoxicillin 500 mg", allowing every consent prompt for the session.
// Every request from every frame and worker is recorded with its full headers and
// body. Requests to non-local hosts are answered locally (route.fulfill) so the
// sentinel never leaves this machine; openrouter.ai is answered by a scripted
// OpenAI-compatible model that calls each tool once, then replies, so the whole
// network (coordinator -> pharmacies -> checker) actually runs.
//
// Usage: node tests/browser/phase0-key-leak.mjs [outDir]
// Exit 1 if the sentinel appears anywhere other than requests to the provider host.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const SENTINEL = 'sk-test-DISQ-CHECK';
const PROVIDER_HOST = 'openrouter.ai';
const APP = 'http://localhost:8000';
const OUT = path.resolve(process.argv[2] || 'audit/phase0');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
fs.mkdirSync(OUT, { recursive: true });

const isLocal = (h) => ['localhost', '127.0.0.1', '[::1]'].includes(h);
const records = [];
const consoleLines = [];

// Scripted OpenAI-compatible model: call the next uncalled tool, else answer.
function scriptedCompletion(body) {
  const called = new Set();
  for (const m of body.messages || []) for (const tc of m.tool_calls || []) called.add(tc.function?.name);
  const next = (body.tools || []).map((t) => t.function).find((f) => f?.name && !called.has(f.name));
  const lastUser = [...(body.messages || [])].reverse().find((m) => m.role === 'user');
  const q = typeof lastUser?.content === 'string' ? lastUser.content : 'Amoxicillin 500 mg';
  const delta = next
    ? { role: 'assistant', tool_calls: [{ index: 0, id: `call_${next.name}`, type: 'function', function: { name: next.name, arguments: JSON.stringify({ query: q, request: q }) } }] }
    : { role: 'assistant', content: 'Scripted answer: results gathered from the tools above.' };
  const chunk = { id: 'x', object: 'chat.completion.chunk', model: 'scripted-test-model', choices: [{ index: 0, delta, finish_reason: next ? 'tool_calls' : 'stop' }] };
  return `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
}

const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const CONTROL = process.env.CONTROL === '1'; // negative control: deliberately leak to a pharmacy
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordHar: { path: path.join(OUT, CONTROL ? 'control.har' : 'network.har') } });

await context.route('**/*', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  if (isLocal(url.hostname)) return route.continue();
  if (url.hostname === PROVIDER_HOST && url.pathname.endsWith('/chat/completions')) {
    let body = {};
    try { body = JSON.parse(req.postData() || '{}'); } catch {}
    if (body.stream) {
      return route.fulfill({ status: 200, headers: { 'Content-Type': 'text/event-stream', 'Access-Control-Allow-Origin': '*' }, body: scriptedCompletion(body) });
    }
    return route.fulfill({ status: 200, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ model: 'scripted-test-model', choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }] }) });
  }
  if (req.method() === 'OPTIONS') {
    return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' } });
  }
  return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'blocked by phase0 test (external host)' });
});

async function record(req, source) {
  let headers = {};
  try { headers = await req.allHeaders(); } catch { headers = req.headers(); }
  const body = req.postData() || '';
  const headerHits = Object.entries(headers).filter(([, v]) => String(v).includes(SENTINEL)).map(([k]) => k);
  records.push({
    source, method: req.method(), url: req.url(), host: new URL(req.url()).host,
    frame: (() => { try { return req.frame()?.url() || ''; } catch { return 'worker'; } })(),
    type: req.resourceType(),
    sentinelIn: [...headerHits.map((h) => `header:${h}`), ...(body.includes(SENTINEL) ? ['body'] : []), ...(req.url().includes(SENTINEL) ? ['url'] : [])],
    hasAuthorization: 'authorization' in headers,
    hasCookie: 'cookie' in headers,
  });
}
context.on('request', (req) => { record(req, 'context'); });
context.on('serviceworker', (w) => consoleLines.push(`serviceworker: ${w.url()}`));

const page = await context.newPage();
page.on('console', (m) => consoleLines.push(`[${m.type()}] ${m.text()}`));
page.on('worker', (w) => consoleLines.push(`worker: ${w.url()}`));

// 1. Save the key via Developer settings on the About page.
await page.goto(`${APP}/about.html`);
await page.click('#btn-open-settings');
await page.selectOption('#provider-select', 'openrouter');
await page.fill('#key-input', SENTINEL);
await page.click('#btn-test-key');
await page.waitForFunction(() => /✓|✗/.test(document.getElementById('key-test-result').textContent), null, { timeout: 15000 });
const testResult = await page.textContent('#key-test-result');
await page.fill('#key-input', SENTINEL);
await page.click('#btn-save-key');
await page.waitForTimeout(500);

// 2. Search from Home, allowing each consent prompt for the session.
await page.goto(`${APP}/`);
await page.waitForFunction(() => !!window.__nsweb?.engine, null, { timeout: 20000 });
const engineState = await page.evaluate(() => ({ byokKeySet: !!window.__nsweb.engine.byokKey, router: window.__nsweb.engine.userRouter?.baseUrl, routerOverride: window.__nsweb.engine.routerOverride }));
if (CONTROL) await page.evaluate((k) => fetch('http://localhost:8001/agent-manifest.json', { headers: { 'X-Leak': k } }).catch(() => {}), SENTINEL);
await page.fill('#search-input', 'Amoxicillin 500 mg near Sabon Gari');
await page.press('#search-input', 'Enter');

const consentLog = [];
const deadline = Date.now() + 90000;
while (Date.now() < deadline) {
  if (await page.isVisible('#consent-overlay:not(.hidden)')) {
    consentLog.push(await page.textContent('#consent-origin'));
    await page.click('#btn-allow-session');
  }
  const done = await page.evaluate(() => {
    const t = document.body.innerText;
    return /Scripted answer|No pharmacies|couldn.t|Something went wrong|results? for/i.test(t) && !document.querySelector('.skeleton:not([hidden])');
  });
  if (done && Date.now() > deadline - 80000) break;
  await page.waitForTimeout(500);
}
await page.waitForTimeout(3000);
await page.screenshot({ path: path.join(OUT, 'results-1440.png'), fullPage: true });

// Open the trace drawer if present and capture it.
const traceBtn = await page.$('#btn-open-trace');
if (traceBtn) { await traceBtn.click().catch(() => {}); await page.waitForTimeout(800); await page.screenshot({ path: path.join(OUT, 'trace-1440.png') }); }

// 3. Where else could the key be? Storage, cookies, trace text, URL, console.
const pageText = await page.evaluate(() => document.body.innerText);
const traceDump = await page.evaluate(() => { try { return JSON.stringify(window.__nsweb.trace.events || window.__nsweb.trace.spans || window.__nsweb.trace); } catch { return ''; } });
const cookies = await context.cookies();
const storageByOrigin = {};
for (const origin of ['http://localhost:8000', 'http://localhost:8001', 'http://localhost:8002', 'http://localhost:8003', 'http://localhost:8004']) {
  const p = await context.newPage();
  await p.goto(`${origin}/agent-manifest.json`).catch(() => {});
  storageByOrigin[origin] = await p.evaluate(() => {
    const out = {};
    for (let i = 0; i < localStorage.length; i++) out[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
    for (let i = 0; i < sessionStorage.length; i++) out['session:' + sessionStorage.key(i)] = sessionStorage.getItem(sessionStorage.key(i));
    return out;
  }).catch(() => ({}));
  await p.close();
}
const finalUrl = page.url();
await context.close(); // writes the HAR
await browser.close();

// 4. Verdict.
const leaks = records.filter((r) => r.sentinelIn.length && new URL(r.url).hostname !== PROVIDER_HOST);
const providerCarries = records.filter((r) => r.sentinelIn.length && new URL(r.url).hostname === PROVIDER_HOST);
const storageHolders = Object.entries(storageByOrigin).filter(([, s]) => JSON.stringify(s).includes(SENTINEL)).map(([o, s]) => `${o} keys: ${Object.keys(s).filter((k) => String(s[k]).includes(SENTINEL)).join(', ')}`);
const other = {
  cookiesWithKey: cookies.filter((c) => c.value.includes(SENTINEL)).map((c) => `${c.domain} ${c.name}`),
  inFinalUrl: finalUrl.includes(SENTINEL),
  inPageText: pageText.includes(SENTINEL),
  inTrace: traceDump.includes(SENTINEL),
  inConsole: consoleLines.filter((l) => l.includes(SENTINEL)),
};
const byHost = {};
for (const r of records) { byHost[r.host] ??= { requests: 0, withSentinel: 0, withAuthorization: 0 }; byHost[r.host].requests++; if (r.sentinelIn.length) byHost[r.host].withSentinel++; if (r.hasAuthorization) byHost[r.host].withAuthorization++; }

const report = { sentinel: SENTINEL, testResult, engineState, consentPrompts: consentLog, byHost, providerRequestsCarryingKey: providerCarries.map((r) => `${r.method} ${r.url} [${r.sentinelIn}]`), leaks, storageHolders, other, finalUrl };
fs.writeFileSync(path.join(OUT, 'requests.json'), JSON.stringify(records, null, 2));
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
fs.writeFileSync(path.join(OUT, 'console.txt'), consoleLines.join('\n'));
console.log(JSON.stringify(report, null, 2));
const fail = leaks.length || other.cookiesWithKey.length || other.inFinalUrl || other.inPageText || other.inTrace || other.inConsole.length || !providerCarries.length;
console.log(fail ? '\nPHASE 0: FAIL' : '\nPHASE 0: PASS — key seen only in requests to ' + PROVIDER_HOST);
process.exit(fail ? 1 : 0);
