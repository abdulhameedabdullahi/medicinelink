// C10: Lighthouse accessibility on Home, Results, the pharmacist dashboard, How it works and
// a pharmacy page, at 360 px (mobile) and 1440 px. Target: 95 or more on each.
//
//   npm i --no-save lighthouse@12     (once; not a project dependency)
//   node tests/browser/a11y-lighthouse.mjs
//
// Lighthouse snapshot mode scores each page in the state a visitor sees it: Results after a
// real search (consent allowed), the dashboard after the demo PIN opens it. Starts the
// scripted model and dev servers itself (ports 8000–8014, 8787, 8799 free). Writes
// audit/a11y/REPORT.md with each page's failing audits.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'audit', 'a11y');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
let lighthouse, puppeteer;
try {
  ({ snapshot: lighthouse } = await import('lighthouse'));
  // Lighthouse's own copy of puppeteer-core, so the page object matches what it expects.
  const lhDir = path.join(ROOT, 'node_modules', 'lighthouse');
  const ppPath = [path.join(lhDir, 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')].find((p) => fs.existsSync(p));
  puppeteer = ppPath ? (await import(pathToFileURL(ppPath).href)).default : (await import('puppeteer-core')).default;
} catch {
  console.error('Needs: npm i --no-save lighthouse@12');
  process.exit(2);
}

const portBusy = (port) => new Promise((resolve) => {
  const s = net.connect(port, 'localhost', () => { s.end(); resolve(true); });
  s.on('error', () => resolve(false));
});
if (await portBusy(8000)) { console.error('Port 8000 is in use: stop the dev server first.'); process.exit(2); }
const children = [];
if (!(await portBusy(8799))) children.push(spawn(process.execPath, ['tests/mock-model.mjs', '8799'], { cwd: ROOT, stdio: 'ignore' }));
children.push(spawn(process.execPath, ['dev-server.mjs'], { cwd: ROOT, env: { ...process.env, ROUTER_LOCAL: 'http://localhost:8799' }, stdio: 'ignore' }));
for (let i = 0; i < 60 && !(await portBusy(8787)); i++) await new Promise((r) => setTimeout(r, 200));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function search(page) {
  await page.goto('http://localhost:8000/', { waitUntil: 'networkidle2' });
  await page.waitForFunction(() => window.__nsweb?.engine);
  await page.click('#btn-intro-skip').catch(() => {});
  await page.click('.btn-example');
  for (let i = 0; i < 400; i++) {
    const done = await page.evaluate(() => document.querySelectorAll('.result-card:not(.result-card--skeleton)').length >= 5 && !document.querySelector('#btn-search').disabled);
    if (done) break;
    await page.evaluate(() => { const b = document.querySelector('#consent-overlay:not(.hidden) #btn-allow-session'); if (b) b.click(); });
    await sleep(150);
  }
}
const PAGES = [
  ['home', async (p) => { await p.goto('http://localhost:8000/', { waitUntil: 'networkidle2' }); }],
  ['results', search],
  ['pharmacist-dashboard', async (p) => {
    await p.goto('http://localhost:8012/fatimas-chemist/dashboard.html', { waitUntil: 'networkidle2' });
    await p.waitForFunction(() => document.getElementById('pin-form')?.hidden);
  }],
  ['how-it-works', async (p) => { await p.goto('http://localhost:8000/about.html', { waitUntil: 'networkidle2' }); }],
  ['pharmacy-page', async (p) => { await p.goto('http://localhost:8012/fatimas-chemist/', { waitUntil: 'networkidle2' }); }],
];
const FORMS = {
  mobile: { width: 360, height: 780, deviceScaleFactor: 2, mobile: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false },
};

fs.mkdirSync(OUT, { recursive: true });
const rows = [];
const details = [];
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
try {
  for (const [name, open] of PAGES) {
    for (const [form, vp] of Object.entries(FORMS)) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport(vp);
      try {
        await open(page);
        await sleep(500);
        const result = await lighthouse(page, {
          config: { extends: 'lighthouse:default', settings: { onlyCategories: ['accessibility'], formFactor: form, screenEmulation: { disabled: true } } },
        });
        const lhr = result.lhr;
        const score = Math.round((lhr.categories.accessibility.score || 0) * 100);
        rows.push([name, form, score]);
        const failing = Object.values(lhr.audits).filter((a) => a.score !== null && a.score < 1 && a.scoreDisplayMode === 'binary');
        fs.writeFileSync(path.join(OUT, `${name}-${form}.json`), JSON.stringify({ score, failing: failing.map((a) => ({ id: a.id, title: a.title, items: (a.details?.items || []).slice(0, 8).map((i) => i.node?.snippet || i.node?.selector || '') })) }, null, 2));
        if (failing.length) details.push(`### ${name} (${form}): ${score}\n\n${failing.map((a) => `- ${a.id}: ${a.title}${a.details?.items?.length ? ` (${a.details.items.length} element${a.details.items.length === 1 ? '' : 's'})` : ''}`).join('\n')}\n`);
        console.log(`  ${String(score).padStart(5)}  ${name} (${form})${failing.length ? `  failing: ${failing.map((a) => a.id).join(', ')}` : ''}`);
      } catch (err) {
        rows.push([name, form, 'error']);
        details.push(`### ${name} (${form}): error\n\n${err.message.split('\n')[0]}\n`);
        console.log(`  error  ${name} (${form}): ${err.message.split('\n')[0]}`);
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  children.forEach((c) => c.kill());
}
const md = `# Lighthouse accessibility (C10)\n\nRun ${new Date().toISOString()}, Lighthouse 12 (snapshot mode), local dev servers, scripted model. Mobile = 360 px, desktop = 1440 px. Target 95+.\n\n| Page | Form | Score |\n|---|---|---|\n${rows.map((r) => `| ${r.join(' | ')} |`).join('\n')}\n\n${details.join('\n') || 'No failing audits.'}\n`;
fs.writeFileSync(path.join(OUT, 'REPORT.md'), md);
const bad = rows.filter((r) => typeof r[2] !== 'number' || r[2] < 95);
console.log(bad.length ? `\n${bad.length} page(s) under 95` : '\nAll pages 95 or more');
process.exit(bad.length ? 1 : 0);
