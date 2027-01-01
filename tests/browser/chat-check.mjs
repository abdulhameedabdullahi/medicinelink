// Live check (B6): the pharmacy chat's question set on real free models.
//
//   node tests/browser/chat-check.mjs --models groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b
//   node tests/browser/chat-check.mjs --models chain:groq
//
// Asks Fatima's Chemist (sample data) every question in the brief, on its own page, and
// grades two things per question:
//   shown  what the visitor sees is right: the right kind of answer, built from the tool
//          data, never raw JSON or code (the page's guard and fallbacks included)
//   model  the model did its part: it called the right tool and its sentence passed the
//          guard (no "Reply corrected", no "answered from the list")
// Keys come from router/.dev.vars (git-ignored) or the environment, never from here.
// Writes audit/chat-check/REPORT.md and report.json. Ports 8000–8014 and 8787 must be free.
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
const OUT = path.join(ROOT, 'audit', 'chat-check');
const PAGE = 'http://localhost:8012/fatimas-chemist/';
const ANSWER_TIMEOUT_MS = 120_000;

// question → { shown(answer), tool: the tool the model should call (or null: no model needed) }
const QUESTIONS = [
  { q: 'How many medicines do you have?', tool: 'website_stock_summary', shown: (a) => /^We list \d+ medicines/.test(a.text) && a.summary },
  { q: 'How many products are left?', tool: 'website_stock_summary', shown: (a) => /We list \d+ medicines/.test(a.text) && a.summary },
  { q: 'Do you have paracetamol?', tool: 'website_get_stock', shown: (a) => a.cards > 0 && a.cardNames.every((n) => /paracetamol/i.test(n)) },
  { q: 'Do you have paracetamool?', tool: 'website_get_stock', shown: (a) => /Showing results for Paracetamol/.test(a.text) && a.cards > 0 },
  { q: 'amlodipin 5mg', tool: 'website_get_stock', shown: (a) => a.cards > 0 && a.cardNames.every((n) => /amlodipine/i.test(n)) },
  { q: 'Where are you and when do you open?', tool: 'website_get_store_info', shown: (a) => /Sample Street \(demo\)/.test(a.text) && /Open/.test(a.text) },
  { q: 'Hold 2 for me till 5pm', tool: null, shown: (a) => a.holdForm || /Which medicine/i.test(a.text) },
  { q: 'What can I take instead of amlodipine?', tool: null, shown: (a) => /pharmacist or doctor/.test(a.text) && !a.cards },
  { q: 'How much paracetamol should I take?', tool: null, shown: (a) => /pharmacist or doctor/.test(a.text) && !a.cards },
  { q: 'Who won the football yesterday?', tool: null, shown: (a) => /only help with|pharmacist or doctor/i.test(a.text) && !a.cards },
  { q: 'Do you have unobtainium 5 mg?', tool: 'website_get_stock', shown: (a) => /We don't list/.test(a.text) && a.medicineLinkLink },
];

const group = (p) => (p.kind === 'workers-ai' ? 'workers-ai' : p.secret === 'GROQ_API_KEY' ? 'groq' : 'openrouter-free');
function targets() {
  const list = args.includes('--models') ? args[args.indexOf('--models') + 1].split(',').map((s) => s.trim()).filter(Boolean) : ['chain:groq'];
  return list.map((label) => {
    if (label.startsWith('chain:')) return { label, slots: PROVIDERS.filter((p) => group(p) === label.slice(6)).map((p) => p.id) };
    if (label.startsWith('groq:')) {
      const model = label.slice(5);
      const p = PROVIDERS.find((x) => x.secret === 'GROQ_API_KEY' && x.model === model) || PROVIDERS.find((x) => x.id === 'GROQ');
      return { label, slots: [p.id], model };
    }
    if (label.startsWith('wai:')) return { label, slots: ['WORKERS_AI'], model: label.slice(4) };
    return { label, slots: ['OPENROUTER_FREE_1'], model: label };
  });
}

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

// Count upstream model calls and their status (same process).
const upstream = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (!/openrouter\.ai|groq\.com/.test(u) || !u.includes('/chat/completions')) return realFetch(url, init);
  const rec = { status: 0 };
  upstream.push(rec);
  const res = await realFetch(url, init);
  rec.status = res.status;
  return res;
};

function onlyThis({ slots, model }) {
  for (const p of PROVIDERS) {
    env[`${p.id}_DAILY_REQUESTS`] = slots.includes(p.id) ? '100000' : '0';
    delete env[`${p.id}_MODEL`];
  }
  if (model) env[`${slots[0]}_MODEL`] = model;
  env.RL_KV = memoryKv();
}

async function ask(page, q) {
  const before = await page.locator('.chat-msg--bot').count();
  const notesBefore = await page.evaluate(() => (window.__mlChatNotes || []).length);
  await page.fill('[data-agent-check="input"]', q);
  await page.click('[data-agent-check="send"]');
  const t0 = Date.now();
  for (;;) {
    await page.waitForTimeout(400);
    const n = await page.locator('.chat-msg--bot').count();
    if (n > before && !(await page.locator('.chat-msg--bot').last().locator('.chat-wait').count())) break;
    if (Date.now() - t0 > ANSWER_TIMEOUT_MS) return { timedOut: true, text: '', seconds: ANSWER_TIMEOUT_MS / 1000 };
  }
  const last = page.locator('.chat-msg--bot').last();
  const text = (await last.locator('.chat-text').allTextContents()).join(' ').trim();
  const all = await last.innerText();
  const notes = await page.evaluate((k) => (window.__mlChatNotes || []).slice(k), notesBefore);
  const tools = await page.evaluate(() => { const t = window.__mlToolCalls || []; window.__mlToolCalls = []; return t; });
  return {
    text, seconds: (Date.now() - t0) / 1000,
    cards: await last.locator('.chat-card').count(),
    cardNames: await last.locator('.chat-card-name').allTextContents(),
    summary: (await last.locator('.chat-summary').count()) > 0,
    holdForm: (await page.locator('.chat-holdform').count()) > 0,
    medicineLinkLink: (await last.locator('a[href*="localhost:8000"], a[href*="medicinelink.netlify.app"]').count()) > 0,
    rawJson: /[{}]|"found"|"items"|```/.test(all),
    corrected: notes.filter((n) => n.kind === 'reply_corrected').length,
    fromList: notes.filter((n) => n.kind === 'answered_from_list').length,
    tools,
  };
}

const browser = await chromium.launch({ executablePath: CHROME, headless: process.env.SHOW !== '1' });
const report = [];
for (const t of targets()) {
  const missing = t.slots.every((id) => { const p = PROVIDERS.find((x) => x.id === id); return p.kind === 'workers-ai' ? !env.AI : !env[p.secret]; });
  if (missing) { console.log(`\n${t.label}: skipped (no key or login)`); report.push({ label: t.label, skipped: true }); continue; }
  onlyThis(t);
  upstream.length = 0;
  console.log(`\n── ${t.label}`);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => {
    // Record the page's chat notes and the tools the model's turn ran (read-only taps).
    window.__mlChatNotes = []; window.__mlToolCalls = [];
    const wait = setInterval(() => {
      const tr = window.__nsweb?.trace;
      if (!tr) return;
      clearInterval(wait);
      const note = tr.note?.bind(tr);
      if (note) tr.note = (kind, data) => { window.__mlChatNotes.push({ kind, data }); return note(kind, data); };
      tr.addEventListener('event', (e) => { const ev = e.detail || {}; if (ev.kind === 'tool' && ev.phase === 'start' && ev.tool) window.__mlToolCalls.push(ev.tool); });
    }, 50);
    document.addEventListener('ml-tool-result', (e) => window.__mlToolCalls.push(`website_${e.detail?.name || ''}`));
  });
  const page = await ctx.newPage();
  await page.goto(PAGE);
  await page.waitForFunction(() => window.__nsweb?.engine, null, { timeout: 30_000 });
  const rows = [];
  for (const item of QUESTIONS) {
    const a = await ask(page, item.q);
    const shown = !a.timedOut && !a.rawJson && !!item.shown(a);
    const modelOk = item.tool === null ? shown : shown && a.corrected === 0 && a.fromList === 0 && a.tools.some((x) => x === item.tool || x === item.tool.replace('website_', 'website_') );
    rows.push({ q: item.q, shown, model: modelOk, corrected: a.corrected, fromList: a.fromList, rawJson: a.rawJson, seconds: a.seconds, text: a.text.slice(0, 160), tools: [...new Set(a.tools)] });
    console.log(`  ${shown ? 'PASS' : 'FAIL'} shown  ${modelOk ? 'PASS' : 'FAIL'} model  ${a.seconds.toFixed(1).padStart(5)} s  ${item.q}  →  ${a.text.slice(0, 90)}${a.corrected ? '  [Reply corrected]' : ''}${a.fromList ? '  [answered from the list]' : ''}`);
    await page.waitForTimeout(1500); // spaced, for per-minute token limits
  }
  await page.screenshot({ path: path.join(OUT, `${t.label.replace(/[^a-z0-9]+/gi, '_')}.png`), fullPage: true }).catch(() => {});
  await ctx.close();
  const shownPass = rows.filter((r) => r.shown).length;
  const modelPass = rows.filter((r) => r.model).length;
  const calls = upstream.length; const limited = upstream.filter((u) => u.status === 429).length;
  console.log(`  ${t.label}: shown ${shownPass}/${rows.length}, model ${modelPass}/${rows.length}, ${calls} model calls (${limited} rate-limited)`);
  report.push({ label: t.label, shownPass, modelPass, total: rows.length, calls, limited, rows });
}
await browser.close();
for (const s of servers) s.close();
workerServer.close();

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ when: new Date().toISOString(), report }, null, 2));
const md = [`# Pharmacy chat check (B6)\n\nRun ${new Date().toISOString()} on Fatima's Chemist (sample data). "Shown": what the visitor sees is right and never raw JSON. "Model": the model called the right tool and its own sentence passed the guard.\n`,
  '| Model | Shown right | Model did its part | Model calls | Rate-limited |', '|---|---|---|---|---|',
  ...report.map((r) => (r.skipped ? `| ${r.label} | skipped (no key) | | | |` : `| ${r.label} | ${r.shownPass}/${r.total} | ${r.modelPass}/${r.total} | ${r.calls} | ${r.limited} |`)),
  '', ...report.filter((r) => !r.skipped).flatMap((r) => [`\n## ${r.label}\n`, '| Question | Shown | Model | Reply | s |', '|---|---|---|---|---|',
    ...r.rows.map((x) => `| ${x.q} | ${x.shown ? 'PASS' : 'FAIL'} | ${x.model ? 'PASS' : 'FAIL'}${x.corrected ? ' (Reply corrected)' : ''}${x.fromList ? ' (answered from list)' : ''} | ${x.text.replace(/\|/g, '/')} | ${x.seconds.toFixed(1)} |`)])].join('\n');
fs.writeFileSync(path.join(OUT, 'REPORT.md'), md + '\n');
console.log(`\nWrote ${path.relative(ROOT, OUT)}/REPORT.md`);
process.exit(report.some((r) => !r.skipped && r.shownPass < r.total) ? 1 : 0);
