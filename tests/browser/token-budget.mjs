// How much model input one search costs, measured the same way every time.
//
//   node tests/browser/token-budget.mjs [--out audit/tokens/<name>.json]
//
// Runs the "Amlodipine 5 mg" search in the real patient app against the scripted test
// model (tests/mock-model.mjs), which logs every model request it receives. For each
// request: which agent sent it, its prompt size (messages + tool definitions) and its
// max_tokens. Tokens are estimated as characters / 4, so compare runs with each other,
// not with a provider's bill. No real model or key is used. Ports 8000–8004, 8787 and
// 8799 must be free.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.chdir(ROOT);
process.env.ROUTER_LOCAL = 'http://localhost:8799';
const args = process.argv.slice(2);
const OUT = args.includes('--out') ? path.resolve(args[args.indexOf('--out') + 1]) : null;
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const { startMockModel, roleOf } = await import('../mock-model.mjs');
const { createServer, SITES, startWorker } = await import('../../dev-server.mjs');
const { server: modelServer, log } = await startMockModel(8799);
const servers = SITES.map(({ port, dir, name }) => createServer(dir, port, name));
const { server: workerServer } = await startWorker(8787);

const est = (s) => Math.ceil(String(s).length / 4);
let result;
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto('http://localhost:8000/');
  await page.waitForFunction(() => window.__nsweb?.engine);
  await page.locator('.btn-example').click();
  const t0 = Date.now();
  await page.locator('#btn-search').click();
  await page.waitForTimeout(300);
  while (await page.locator('#btn-search').isDisabled()) {
    const card = page.locator('#consent-overlay:not(.hidden) #btn-allow-session');
    if (await card.isVisible().catch(() => false)) await card.click().catch(() => {});
    if (Date.now() - t0 > 120_000) throw new Error('search did not finish');
    await page.waitForTimeout(100);
  }
  const rows = await page.locator('.result-card:not(.result-card--skeleton)').evaluateAll((els) => els.map((el) => `${el.querySelector('.card-name')?.textContent.trim()}=${el.querySelector('.stock-badge')?.textContent.trim()}`));
  const calls = log.map(({ body }) => {
    const system = (body.messages || []).filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    const tools = body.tools || [];
    const messagesTokens = est(JSON.stringify(body.messages || []));
    const toolsTokens = est(JSON.stringify(tools));
    return { agent: roleOf(system), messages: (body.messages || []).length, tools: tools.map((t) => t.function?.name), systemTokens: est(system), messagesTokens, toolsTokens, promptTokens: messagesTokens + toolsTokens, maxTokens: body.max_tokens ?? null };
  });
  const byAgent = {};
  for (const c of calls) {
    const a = (byAgent[c.agent] ||= { calls: 0, promptTokens: 0, maxTokens: 0 });
    a.calls++; a.promptTokens += c.promptTokens; a.maxTokens += c.maxTokens || 0;
  }
  // The first prompt of each agent, to see what its tokens are spent on.
  const firstPrompt = {};
  for (const { body } of log) {
    const sys = (body.messages || []).filter((m) => m.role === 'system').map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
    firstPrompt[roleOf(sys)] ||= { system: sys, tools: body.tools };
  }
  const total = { calls: calls.length, promptTokens: calls.reduce((n, c) => n + c.promptTokens, 0), maxTokens: calls.reduce((n, c) => n + (c.maxTokens || 0), 0) };
  result = { at: new Date().toISOString(), rows, seconds: (Date.now() - t0) / 1000, total, byAgent, calls, firstPrompt };
} finally {
  await browser.close();
  for (const s of [...servers, workerServer, modelServer]) s.close?.();
}

console.log(`rows: ${result.rows.join(' | ')}`);
console.log(`model calls: ${result.total.calls}   prompt tokens (est.): ${result.total.promptTokens}   max_tokens asked: ${result.total.maxTokens}`);
for (const [agent, a] of Object.entries(result.byAgent)) console.log(`  ${agent.padEnd(14)} ${String(a.calls).padStart(3)} calls  ${String(a.promptTokens).padStart(7)} prompt tokens`);
console.log('largest calls:');
for (const c of [...result.calls].sort((a, b) => b.promptTokens - a.promptTokens).slice(0, 5)) console.log(`  ${c.agent.padEnd(14)} ${c.promptTokens} (system ${c.systemTokens}, tools ${c.toolsTokens}: ${c.tools.join(', ')})  max_tokens ${c.maxTokens}`);
if (OUT) { fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(result, null, 2)); console.log(`written: ${path.relative(ROOT, OUT)}`); }
process.exit(0);
