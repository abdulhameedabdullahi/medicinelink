// Live check: does each router provider complete a full MedicineLink search with tool calls,
// how many tokens and seconds does a search take, and how many searches a day do the free
// tiers allow?
//
//   node tests/browser/model-check.mjs --models chain:all
//   node tests/browser/model-check.mjs --models chain:groq,chain:workers-ai,chain:openrouter-free
//   node tests/browser/model-check.mjs --models wai:@cf/zai-org/glm-4.7-flash,wai:@cf/moonshotai/kimi-k2.6
//   node tests/browser/model-check.mjs --models groq:openai/gpt-oss-120b,z-ai/glm-5.3:free
//   (no --models: chain:all and each provider group)
//
// Targets: chain:all (the router exactly as deployed), chain:<group> (only that group's
// slots: groq, workers-ai, openrouter-free), groq:<model>, wai:<model> (one Workers AI
// model), or an OpenRouter model id.
//
// Keys are never pasted anywhere: GROQ_API_KEY and OPENROUTER_API_KEY come from
// router/.dev.vars (git-ignored) or the environment; Workers AI uses your
// `npx wrangler login` (WORKERS_AI=1 is set here). Real model calls; ports 8000–8004 and
// 8787 must be free.
//
// A search is "Amlodipine 5 mg" in the real patient app, allowing each pharmacy. PASS needs:
//   - the five Kano pharmacies' rows, with the availability in their files
//     (Fatima's Chemist: Has it · Unity Pharmacy: Few left · Gyadi-Gyadi Family Pharmacy:
//     Few left · Al-Hasan Pharmacy: Not today · Tarauni Care Chemist: Not listed),
//     each matched to its pharmacy (so checked against that pharmacy's file);
//   - at least one tool call; and for a single model, every call answered by that model.
// Tokens: the providers' own usage figures where they send them, else an estimate
// (characters / 4), marked "~". Writes audit/model-check/REPORT.md and report.json.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.chdir(ROOT);
process.env.WORKERS_AI ??= '1';
const { PROVIDERS } = await import('../../router/src/providers.js');
const { createServer, SITES, startWorker, memoryKv } = await import('../../dev-server.mjs');

const args = process.argv.slice(2);
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const SEARCH_TIMEOUT_MS = Number(process.env.SEARCH_TIMEOUT_MS || 150_000);
const OUT = path.join(ROOT, 'audit/model-check');
const EXPECTED = { "Fatima's Chemist": 'Has it', 'Unity Pharmacy': 'Few left', 'Gyadi-Gyadi Family Pharmacy': 'Few left', 'Al-Hasan Pharmacy': 'Not today', 'Tarauni Care Chemist': 'Not listed' };

// Free-tier limits used for "searches a day" (sources in docs/DEPLOY.md):
// Groq free: 100 calls a day and 8,000 tokens a minute per model (response headers, 30 Dec).
// Workers AI: 10,000 neurons a day per account; neurons per million tokens below
// (developers.cloudflare.com/workers-ai/platform/pricing). OpenRouter free: 50 calls a day
// per account with no credit bought (openrouter.ai/api/v1/key, 30 Dec).
const GROQ_CALLS_PER_DAY = 100;
const WAI_NEURONS_PER_DAY = 10_000;
const WAI_NEURONS_PER_M = {
  '@cf/zai-org/glm-4.7-flash': { in: 5_500, out: 36_400 },
  '@cf/openai/gpt-oss-120b': { in: 31_818, out: 68_182 },
  '@cf/moonshotai/kimi-k2.6': { in: 86_364, out: 363_636 },
};
const OPENROUTER_FREE_CALLS_PER_DAY = 50;

const group = (p) => (p.secret === 'GROQ_API_KEY' ? 'groq' : p.kind === 'workers-ai' ? 'workers-ai' : p.needsCredit ? 'openrouter-paid' : 'openrouter-free');

/** Targets as { label, slot, slots?, model }. */
function targets() {
  const list = args.includes('--models')
    ? args[args.indexOf('--models') + 1].split(',').map((s) => s.trim()).filter(Boolean)
    : ['chain:all', 'chain:groq', 'chain:workers-ai', 'chain:openrouter-free'];
  return list.map((label) => {
    if (label === 'chain:all') return { label, slots: PROVIDERS.map((p) => p.id), slot: PROVIDERS[0].id, model: 'chain' };
    if (label.startsWith('chain:')) {
      const slots = PROVIDERS.filter((p) => group(p) === label.slice(6)).map((p) => p.id);
      if (!slots.length) throw new Error(`no providers in ${label}`);
      return { label, slots, slot: slots[0], model: 'chain' };
    }
    if (label.startsWith('groq:')) return { label, slot: 'GROQ', model: label.slice(5) };
    if (label.startsWith('wai:')) return { label, slot: 'WORKERS_AI', model: label.slice(4) };
    return { label, slot: label.endsWith(':free') ? 'OPENROUTER_FREE_1' : 'OPENROUTER_PAID', model: label };
  });
}

// ── Watch the worker's upstream calls (same process): status, model, tool calls, usage.
const upstream = [];
function readAnswer(rec, text) {
  const served = text.match(/"model"\s*:\s*"([^"]+)"/);
  if (served) rec.served = served[1];
  const ids = text.match(/"tool_calls"\s*:\s*\[\s*\{\s*(?:"index"\s*:\s*\d+\s*,\s*)?"id"\s*:\s*"[^"]+"/g);
  rec.toolCalls = ids ? ids.length : (/"tool_calls"\s*:\s*\[\s*\{/.test(text) ? 1 : 0);
  // The last usage object in the answer (streams send it in the final chunk; Groq inside x_groq).
  const usages = [...text.matchAll(/"usage"\s*:\s*(\{[^{}]*\})/g)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
  const u = usages.at(-1);
  if (u && (u.prompt_tokens || u.input_tokens)) rec.usage = { in: u.prompt_tokens ?? u.input_tokens, out: u.completion_tokens ?? u.output_tokens ?? 0 };
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const host = new URL(String(url)).hostname;
  if (!/openrouter\.ai|groq\.com/.test(host) || !String(url).includes('/chat/completions')) return realFetch(url, init);
  let sent = {};
  try { sent = JSON.parse(init?.body || '{}'); } catch { /* not JSON */ }
  const rec = { provider: host.includes('groq') ? 'groq' : 'openrouter', asked: sent.model, status: 0, served: null, toolCalls: 0, usage: null, estIn: Math.ceil(String(init?.body || '').length / 4), error: null };
  upstream.push(rec);
  let res;
  try { res = await realFetch(url, init); } catch (err) { rec.error = err.name === 'AbortError' ? 'timeout' : err.message; throw err; }
  rec.status = res.status;
  rec.done = res.clone().text().then((text) => {
    if (!res.ok) { rec.error = text.slice(0, 300); return; }
    readAnswer(rec, text);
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

const servers = SITES.map(({ port, dir, name, shared }) => createServer(dir, port, name, { shared }));
const fromShell = Object.fromEntries(['OPENROUTER_API_KEY', 'GROQ_API_KEY'].filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
const { server: workerServer, env, providers } = await startWorker(8787, { IP_REQUESTS_PER_HOUR: '100000', ...fromShell });
console.log(`providers available: ${providers.join(', ') || 'none'}`);

// Workers AI calls go through env.AI, not fetch: watch them there.
if (env.AI) {
  const ai = env.AI;
  env.AI = {
    run: async (model, inputs) => {
      const rec = { provider: 'workers-ai', asked: model, status: 0, served: model, toolCalls: 0, usage: null, estIn: Math.ceil(JSON.stringify(inputs).length / 4), error: null };
      upstream.push(rec);
      try {
        const out = await ai.run(model, inputs);
        rec.status = 200;
        readAnswer(rec, JSON.stringify(out));
        rec.served = model;
        return out;
      } catch (err) {
        rec.status = 500;
        rec.error = String(err?.message || err).slice(0, 300);
        throw err;
      }
    },
  };
}

const ready = (t) => {
  const slots = t.slots || [t.slot];
  const missing = slots.filter((id) => {
    const p = PROVIDERS.find((x) => x.id === id);
    return p.kind === 'workers-ai' ? !env.AI : !env[p.secret];
  });
  return missing.length === slots.length ? `no ${[...new Set(missing.map((id) => { const p = PROVIDERS.find((x) => x.id === id); return p.kind === 'workers-ai' ? 'Workers AI login' : p.secret; }))].join(', ')}` : null;
};

/** Enable only the target's slots (one slot: with its model). */
function onlyThis({ slot, slots, model }) {
  const on = slots || [slot];
  for (const p of PROVIDERS) {
    env[`${p.id}_DAILY_REQUESTS`] = on.includes(p.id) ? '100000' : '0';
    delete env[`${p.id}_MODEL`];
  }
  if (!slots) env[`${slot}_MODEL`] = model;
  env.RL_KV = memoryKv();
}

async function runSearch(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto('http://localhost:8000/');
  await page.waitForFunction(() => window.__nsweb?.engine, null, { timeout: 30_000 });
  await page.locator('#btn-intro-skip').click().catch(() => {});
  await page.evaluate(() => localStorage.setItem('ml_place', JSON.stringify({ place: 'kano', area: '' })));
  const started = Date.now();
  await page.locator('.btn-example').first().click(); // one tap searches
  const deadline = started + SEARCH_TIMEOUT_MS;
  let timedOut = false;
  let consentMs = 0;
  await page.waitForTimeout(300);
  for (;;) {
    const card = page.locator('#consent-overlay:not(.hidden) #btn-allow-session');
    if (await card.isVisible().catch(() => false)) { const c0 = Date.now(); await card.click().catch(() => {}); consentMs += Date.now() - c0; }
    if (!(await page.locator('#btn-search').isDisabled())) break;
    if (Date.now() > deadline) { timedOut = true; break; }
    await page.waitForTimeout(200);
  }
  const seconds = (Date.now() - started) / 1000;
  const rows = await page.locator('.result-card:not(.result-card--skeleton)').evaluateAll((els) => els.map((el) => ({
    name: el.querySelector('.card-name')?.textContent.trim(), badge: el.querySelector('.stock-badge')?.textContent.trim(),
  })));
  const resultsText = (await page.locator('#results-body').textContent().catch(() => '')) || '';
  await page.locator('#btn-open-trace').click().catch(() => {});
  const trace = (await page.locator('#trace-log').textContent().catch(() => '')) || '';
  await page.locator('#btn-close-trace').click().catch(() => {});
  fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
  const file = path.join(OUT, 'shots', `${Date.now()}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  await ctx.close();
  return { rows, resultsText, trace, errors, timedOut, seconds, shot: path.relative(ROOT, file) };
}

/** How many such searches a day the free tiers allow, from this search's calls. */
function searchesPerDay(ok) {
  const out = {};
  const byProvider = (name) => ok.filter((c) => c.provider === name);
  const groq = byProvider('groq');
  if (groq.length) {
    const models = PROVIDERS.filter((p) => group(p) === 'groq').length;
    out.groq = Math.floor((GROQ_CALLS_PER_DAY * models) / groq.length);
  }
  const wai = byProvider('workers-ai');
  if (wai.length) {
    let neurons = 0;
    for (const c of wai) {
      const rate = WAI_NEURONS_PER_M[c.asked];
      if (!rate) continue;
      neurons += ((c.usage?.in ?? c.estIn) * rate.in + (c.usage?.out ?? 300) * rate.out) / 1e6;
    }
    out.workersAi = neurons ? Math.floor(WAI_NEURONS_PER_DAY / neurons) : null;
    out.workersAiNeuronsPerSearch = Math.round(neurons);
  }
  const or = byProvider('openrouter');
  if (or.length) out.openrouterFree = Math.floor(OPENROUTER_FREE_CALLS_PER_DAY / or.length);
  return out;
}

const results = [];
const browser = await chromium.launch({ executablePath: CHROME, headless: process.env.SHOW !== '1' });
try {
  for (const t of targets()) {
    console.log(`\n── ${t.label}`);
    const skip = ready(t);
    if (skip) { console.log(`   SKIP: ${skip}`); results.push({ ...t, verdict: 'SKIP', why: skip }); continue; }
    onlyThis(t);
    const from = upstream.length;
    let run;
    try { run = await runSearch(browser); } catch (err) { run = { rows: [], resultsText: '', trace: '', errors: [err.message], timedOut: false, seconds: null }; }
    const calls = upstream.slice(from);
    await Promise.all(calls.map((c) => c.done).filter(Boolean));
    const ok = calls.filter((c) => c.status === 200);
    const failed = calls.filter((c) => c.status !== 200);
    const toolCalls = ok.reduce((n, c) => n + c.toolCalls, 0);
    const served = [...new Set(ok.map((c) => c.served).filter(Boolean))];
    const foreign = t.slots ? [] : served.filter((s) => !sameModel(s, t.model));
    const byName = Object.fromEntries(run.rows.map((r) => [r.name, r.badge]));
    const rowProblems = Object.entries(EXPECTED).filter(([n, b]) => byName[n] !== b).map(([n, b]) => `${n}: ${byName[n] || 'missing'} (file: ${b})`);
    const unverified = (run.trace.match(/not checked \(no permission or no file\)/g) || []).length;
    const mismatches = (run.trace.match(/model said/g) || []).length;
    const reported = ok.every((c) => c.usage);
    const tokensIn = ok.reduce((n, c) => n + (c.usage?.in ?? c.estIn), 0);
    const tokensOut = ok.reduce((n, c) => n + (c.usage?.out ?? 0), 0);
    const byProvider = {};
    for (const c of ok) byProvider[c.provider] = (byProvider[c.provider] || 0) + 1;
    const why = [];
    if (run.timedOut) why.push(`search did not finish in ${SEARCH_TIMEOUT_MS / 1000}s`);
    if (/very busy/.test(run.resultsText)) why.push('busy reply');
    if (rowProblems.length) why.push(`rows: ${rowProblems.join('; ')}`);
    if (unverified) why.push(`${unverified} row(s) not matched to a pharmacy file`);
    if (!toolCalls) why.push('no tool calls');
    if (foreign.length) why.push(`answered by another model: ${foreign.join(', ')}`);
    if (failed.length) why.push(`${failed.length} failed call(s): ${summarizeFailures(failed)}`);
    if (run.errors.length) why.push(`page errors: ${run.errors.slice(0, 2).join(' | ')}`);
    const verdict = !run.timedOut && !rowProblems.length && !unverified && toolCalls > 0 && !foreign.length ? 'PASS' : 'FAIL';
    const r = {
      ...t, verdict, why: why.join(' · '), seconds: run.seconds, modelCalls: calls.length, okCalls: ok.length, byProvider, toolCalls,
      tokensIn, tokensOut, tokensReported: reported, mismatches, served, perDay: searchesPerDay(ok), rows: run.rows, shot: run.shot,
      traceEnd: run.trace.replace(/\s+/g, ' ').slice(-700),
    };
    results.push(r);
    console.log(`   ${verdict}  ${r.seconds ?? '–'}s  calls ${ok.length}/${calls.length} ok ${JSON.stringify(byProvider)}  tool calls ${toolCalls}  tokens ${reported ? '' : '~'}${tokensIn}+${tokensOut}`);
    console.log(`   rows: ${run.rows.map((x) => `${x.name}=${x.badge}`).join(' | ') || 'none'}`);
    console.log(`   searches a day on free tiers (from this search): ${JSON.stringify(r.perDay)}`);
    if (r.why) console.log(`   ${r.why}`);
    if (served.length) console.log(`   answered by: ${served.join(', ')}`);
    if (verdict === 'FAIL' && process.env.MC_DEBUG) console.log(`   trace end: ${r.traceEnd}`);
  }
} finally {
  await browser.close();
  for (const s of [...servers, workerServer]) s.close?.();
}

function sameModel(served, asked) {
  const base = (s) => s.toLowerCase().replace(/:free$/, '').replace(/^@cf\//, '').replace(/^[^/]+\//, '').replace(/-\d{8}$|-\d{4}-\d{2}-\d{2}$/, '');
  return base(served) === base(asked) || base(served).startsWith(base(asked)) || base(asked).startsWith(base(served));
}
function summarizeFailures(list) {
  const counts = {};
  for (const c of list) {
    const msg = (c.error || '').match(/"message"\s*:\s*"([^"]{0,90})/)?.[1] || (c.error || '').slice(0, 90);
    const k = `${c.provider} ${c.status || 'none'}${msg ? ` ${msg}` : ''}`;
    counts[k] = (counts[k] || 0) + 1;
  }
  return Object.entries(counts).map(([k, n]) => `${n}× ${k}`).join('; ');
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
const perDay = (d = {}) => [d.groq != null && `Groq ${d.groq}`, d.workersAi != null && `Workers AI ${d.workersAi} (${d.workersAiNeuronsPerSearch} neurons each)`, d.openrouterFree != null && `OpenRouter free ${d.openrouterFree}`].filter(Boolean).join(' · ') || '–';
const md = [
  `# Router model check — ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, '',
  'Search "Amlodipine 5 mg" in the real patient app. Tokens: provider-reported where sent, else "~" estimate (characters / 4).', '',
  '| Target | Result | Seconds | Model calls ok (by provider) | Tool calls | Tokens in + out | Searches a day on free tiers | Notes |',
  '|---|---|---|---|---|---|---|---|',
  ...results.map((r) => `| \`${r.label}\` | **${r.verdict}** | ${r.seconds ?? '–'} | ${r.okCalls ?? '–'}/${r.modelCalls ?? '–'} ${r.byProvider ? JSON.stringify(r.byProvider).replace(/[{}"]/g, '') : ''} | ${r.toolCalls ?? '–'} | ${r.tokensIn == null ? '–' : `${r.tokensReported ? '' : '~'}${r.tokensIn} + ${r.tokensOut}`} | ${perDay(r.perDay)} | ${[r.why, r.served?.length ? `answered by ${r.served.join(', ')}` : ''].filter(Boolean).join(' · ').replace(/\|/g, '/')} |`),
  '',
];
fs.writeFileSync(path.join(OUT, 'REPORT.md'), md.join('\n'));
console.log(`\n${results.filter((r) => r.verdict === 'PASS').length}/${results.filter((r) => r.verdict !== 'SKIP').length} passed. Report: audit/model-check/REPORT.md`);
process.exit(results.some((r) => r.verdict === 'FAIL') ? 1 : 0);
