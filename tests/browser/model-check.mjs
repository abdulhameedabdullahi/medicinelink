// Live check: does each router model complete a full MedicineLink search with tool calls?
//
//   node tests/browser/model-check.mjs                 the router's own chain (src/providers.js)
//   node tests/browser/model-check.mjs --candidates    plus other free/paid candidates
//   node tests/browser/model-check.mjs --models z-ai/glm-5.3:free,groq:openai/gpt-oss-120b
//   node tests/browser/model-check.mjs --models chain:all,chain:groq   the whole chain, or the Groq slots, as the router runs them
//
// Needs real keys: OPENROUTER_API_KEY and GROQ_API_KEY in router/.dev.vars (git-ignored)
// or in the environment.
// Uses REAL model calls (the paid model costs a few cents at most). Ports 8000–8004 and
// 8787 must be free: it starts its own sites and the real worker code in this process.
//
// For each model, only that model is enabled in the worker (no fallback), then a browser
// searches "Amlodipine 5 mg" and allows each pharmacy. PASS needs all of:
//   - the three pharmacies' rows, with the availability in their files
//     (Fatima's Chemist: Has it · Unity Pharmacy: Few left · Al-Hasan Pharmacy: Not today)
//   - at least one tool call in the model's answers, and every call answered by that model
// Also reported: model calls, tool calls, rows the page had to correct from the files
// (peer-mismatch), time. Writes audit/model-check/REPORT.md and report.json.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.chdir(ROOT);
const { PROVIDERS } = await import('../../router/src/providers.js');
const { createServer, SITES, startWorker, memoryKv } = await import('../../dev-server.mjs');

const args = process.argv.slice(2);
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SEARCH_TIMEOUT_MS = Number(process.env.SEARCH_TIMEOUT_MS || 300_000);
const OUT = path.join(ROOT, 'audit/model-check');
const EXPECTED = { "Fatima's Chemist": 'Has it', 'Unity Pharmacy': 'Few left', 'Al-Hasan Pharmacy': 'Not today' };

const CANDIDATES = [
  'z-ai/glm-5.3:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3.5-lightning:free', 'prime-intellect/intellect-4:free', 'particle-ai/particle-1:free',
  'recursive/flint-v1.1:free', 'scaledown/toolcall:free',
  'anthropic/claude-haiku-5.5', 'openai/gpt-6-luna',
  'openrouter/free',
  'groq:openai/gpt-oss-120b',
];

/** Targets as { label, slot, model }: which provider entry runs it, with which model. */
function targets() {
  let list;
  if (args.includes('--models')) list = args[args.indexOf('--models') + 1].split(',').map((s) => s.trim()).filter(Boolean);
  else {
    list = PROVIDERS.map((p) => (p.id === 'GROQ' ? `groq:${p.model}` : p.model));
    if (args.includes('--candidates')) for (const c of CANDIDATES) if (!list.includes(c)) list.push(c);
  }
  return list.map((label) => {
    if (label === 'chain:all') return { label, slots: PROVIDERS.map((p) => p.id), slot: PROVIDERS[0].id, model: 'chain' };
    if (label === 'chain:groq') return { label, slots: PROVIDERS.filter((p) => p.secret === 'GROQ_API_KEY').map((p) => p.id), slot: 'GROQ', model: 'chain' };
    if (label.startsWith('groq:')) return { label, slot: 'GROQ', model: label.slice(5) };
    const free = label.endsWith(':free') || label === 'openrouter/free';
    return { label, slot: free ? 'OPENROUTER_FREE_1' : 'OPENROUTER_PAID', model: label };
  });
}

// ── Watch the worker's upstream calls (same process): status, model served, tool calls.
const upstream = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const host = new URL(String(url)).hostname;
  if (!/openrouter\.ai|groq\.com/.test(host)) return realFetch(url, init);
  let sent = {};
  try { sent = JSON.parse(init?.body || '{}'); } catch { /* not JSON */ }
  const rec = { host, asked: sent.model, status: 0, served: null, toolCalls: 0, error: null, t: Date.now() };
  upstream.push(rec);
  let res;
  try { res = await realFetch(url, init); } catch (err) { rec.error = err.name === 'AbortError' ? 'timeout' : err.message; throw err; }
  rec.status = res.status;
  res.clone().text().then((text) => {
    if (!res.ok) { rec.error = text.slice(0, 300); if (process.env.MC_DEBUG) console.log("   upstream error:", text.slice(0, 400)); return; }
    const served = text.match(/"model"\s*:\s*"([^"]+)"/);
    if (served) rec.served = served[1];
    // Streamed: each tool call starts with an "id" inside "tool_calls"; plain JSON: count entries.
    const ids = text.match(/"tool_calls"\s*:\s*\[\s*\{\s*(?:"index"\s*:\s*\d+\s*,\s*)?"id"\s*:\s*"[^"]+"/g);
    rec.toolCalls = ids ? ids.length : (/"tool_calls"\s*:\s*\[\s*\{/.test(text) ? 1 : 0);
  }).catch((err) => { rec.error = `read: ${err.message}`; });
  return res;
};

const portBusy = (port) => new Promise((resolve) => {
  const s = net.connect(port, 'localhost', () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});
for (const port of [...SITES.map((s) => s.port), 8787]) {
  if (await portBusy(port)) { console.error(`Port ${port} is in use: stop the dev server first.`); process.exit(2); }
}

const servers = SITES.map(({ port, dir, name }) => createServer(dir, port, name));
const fromShell = Object.fromEntries(['OPENROUTER_API_KEY', 'GROQ_API_KEY'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
const { server: workerServer, env, providers } = await startWorker(8787, { IP_REQUESTS_PER_HOUR: '100000', ...fromShell });
const keyFor = Object.fromEntries(PROVIDERS.map((p) => [p.id, p.secret]));
console.log(`keys found: ${providers.join(', ') || 'none'}`);

/** Enable only `slot`, running `model`. */
function onlyThis({ slot, slots, model }) {
  const on = slots || [slot];
  for (const p of PROVIDERS) {
    env[`${p.id}_DAILY_REQUESTS`] = on.includes(p.id) ? '100000' : '0';
    delete env[`${p.id}_MODEL`];
  }
  if (!slots) env[`${slot}_MODEL`] = model;
  env[`${slot}_DAILY_USD`] = '5';
  env.RL_KV = memoryKv();
}

async function runSearch(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('http://localhost:8000/');
  await page.waitForFunction(() => window.__nsweb?.engine, null, { timeout: 30_000 });
  await page.locator('.btn-example').click();
  await page.locator('#btn-search').click();
  const deadline = Date.now() + SEARCH_TIMEOUT_MS;
  let timedOut = false;
  await page.waitForTimeout(500);
  for (;;) {
    const card = page.locator('#consent-overlay:not(.hidden) #btn-allow-session');
    if (await card.isVisible().catch(() => false)) await card.click().catch(() => {});
    if (!(await page.locator('#btn-search').isDisabled())) break;
    if (Date.now() > deadline) { timedOut = true; break; }
    await page.waitForTimeout(250);
  }
  const rows = await page.locator('.result-card:not(.result-card--skeleton)').evaluateAll((els) => els.map((el) => ({
    name: el.querySelector('.card-name')?.textContent.trim(), badge: el.querySelector('.stock-badge')?.textContent.trim(),
  })));
  const resultsText = (await page.locator('#results-body').textContent().catch(() => '')) || '';
  await page.locator('#btn-open-trace').click().catch(() => {});
  const trace = (await page.locator('#trace-log').textContent().catch(() => '')) || '';
  const shot = path.join(OUT, 'shots');
  fs.mkdirSync(shot, { recursive: true });
  await page.locator('#btn-close-trace').click().catch(() => {});
  const file = path.join(shot, `${Date.now()}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  await ctx.close();
  return { rows, resultsText, trace, errors, timedOut, shot: path.relative(ROOT, file) };
}

const results = [];
const browser = await chromium.launch({ executablePath: CHROME, headless: process.env.SHOW !== '1' });
try {
  for (const t of targets()) {
    console.log(`\n── ${t.label}`);
    if (!t.slots && !env[keyFor[t.slot]]) {
      console.log(`   SKIP: no ${keyFor[t.slot]} (router/.dev.vars or environment)`);
      results.push({ ...t, verdict: 'SKIP', why: `no ${keyFor[t.slot]}` });
      continue;
    }
    onlyThis(t);
    const from = upstream.length;
    const started = Date.now();
    let run;
    try { run = await runSearch(browser); } catch (err) { run = { rows: [], resultsText: '', trace: '', errors: [err.message], timedOut: false }; }
    await new Promise((r) => setTimeout(r, 300)); // let the last response bodies finish reading
    const calls = upstream.slice(from);
    const ok = calls.filter((c) => c.status === 200);
    const failed = calls.filter((c) => c.status !== 200);
    const toolCalls = ok.reduce((n, c) => n + c.toolCalls, 0);
    const served = [...new Set(ok.map((c) => c.served).filter(Boolean))];
    const foreign = t.model === 'openrouter/free' || t.slots ? [] : served.filter((s) => !sameModel(s, t.model));
    const byName = Object.fromEntries(run.rows.map((r) => [r.name, r.badge]));
    const rowProblems = Object.entries(EXPECTED).filter(([n, b]) => byName[n] !== b).map(([n, b]) => `${n}: ${byName[n] || 'missing'} (file: ${b})`);
    const mismatches = (run.trace.match(/model said/g) || []).length;
    const why = [];
    if (run.timedOut) why.push(`search did not finish in ${SEARCH_TIMEOUT_MS / 1000}s`);
    if (/very busy/.test(run.resultsText)) why.push('busy reply (every call to the model failed)');
    if (rowProblems.length) why.push(`rows: ${rowProblems.join('; ')}`);
    if (!toolCalls) why.push('no tool calls');
    if (foreign.length) why.push(`answered by another model: ${foreign.join(', ')}`);
    if (failed.length) why.push(`${failed.length} failed call(s): ${summarizeFailures(failed)}`);
    if (run.errors.length) why.push(`page errors: ${run.errors.slice(0, 2).join(' | ')}`);
    // Failed calls alone do not fail a model when the search still completed correctly.
    const verdict = !run.timedOut && !rowProblems.length && toolCalls > 0 && !foreign.length ? 'PASS' : 'FAIL';
    const r = { ...t, verdict, why: why.join(' · '), seconds: Math.round((Date.now() - started) / 1000), modelCalls: calls.length, okCalls: ok.length, toolCalls, mismatches, served, rows: run.rows, shot: run.shot, traceEnd: run.trace.replace(/\s+/g, ' ').slice(-700) };
    results.push(r);
    console.log(`   ${verdict}  ${r.seconds}s  calls ${ok.length}/${calls.length} ok  tool calls ${toolCalls}  corrected rows ${mismatches}`);
    console.log(`   rows: ${run.rows.map((x) => `${x.name}=${x.badge}`).join(' | ') || 'none'}`);
    if (r.why) console.log(`   ${r.why}`);
    if (served.length) console.log(`   answered by: ${served.join(', ')}`);
    if (verdict === 'FAIL' && process.env.MC_DEBUG) console.log(`   trace end: ${r.traceEnd}`);
  }
} finally {
  await browser.close();
  for (const s of [...servers, workerServer]) s.close?.();
}

function sameModel(served, asked) {
  const base = (s) => s.toLowerCase().replace(/:free$/, '').replace(/^[^/]+\//, '').replace(/-\d{8}$|-\d{4}-\d{2}-\d{2}$/, '');
  return base(served) === base(asked) || base(served).startsWith(base(asked)) || base(asked).startsWith(base(served));
}
function summarizeFailures(list) {
  const counts = {};
  for (const c of list) {
    const msg = (c.error || '').match(/"message"\s*:\s*"([^"]{0,90})/)?.[1] || (c.error || '').slice(0, 60);
    const k = `HTTP ${c.status || 'none'}${msg ? ` ${msg}` : ''}`;
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts).map(([k, n]) => `${n}× ${k}`).join('; ');
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
const md = [
  `# Router model check — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
  'Search "Amlodipine 5 mg" in the real patient app, one model at a time (no fallback).', '',
  '| Model | Slot | Result | Time | Model calls ok | Tool calls | Rows corrected from files | Notes |',
  '|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| \`${r.label}\` | ${r.slot} | **${r.verdict}** | ${r.seconds ?? '–'}s | ${r.okCalls ?? '–'}/${r.modelCalls ?? '–'} | ${r.toolCalls ?? '–'} | ${r.mismatches ?? '–'} | ${[r.why, r.served?.length ? `answered by ${r.served.join(', ')}` : ''].filter(Boolean).join(' · ').replace(/\|/g, '/')} |`),
  '',
];
fs.writeFileSync(path.join(OUT, 'REPORT.md'), md.join('\n'));
console.log(`\n${results.filter((r) => r.verdict === 'PASS').length}/${results.length} passed. Report: audit/model-check/REPORT.md`);
process.exit(results.some((r) => r.verdict === 'FAIL') ? 1 : 0);
