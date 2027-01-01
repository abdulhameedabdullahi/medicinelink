import { chromium } from 'playwright-core';
const OUT = 'C:/Users/AS/AppData/Local/Temp/claude/s/905761017062/scratchpad/shots/';
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await p.goto('http://localhost:8000/');
await p.waitForTimeout(1500);
console.log('intro visible', await p.isVisible('#intro'));
await p.screenshot({ path: OUT + 'home-390.png', fullPage: true });
await p.click('#btn-intro-skip');
await p.click('[data-place="lagos"]');
console.log('label', await p.textContent('#location-label'));
await p.click('[data-place="kano"]');
await p.click('.btn-example >> nth=0');
for (let i = 0; i < 240; i++) {
  if (await p.isVisible('#btn-allow-all')) { console.log('consent:', await p.textContent('#consent-title'), '|', await p.textContent('#consent-origin')); await p.click('#btn-allow-all'); }
  else if (await p.isVisible('#btn-allow-once')) { console.log('consent2:', await p.textContent('#consent-title')); await p.click('#btn-allow-once'); }
  if ((await p.locator('.result-card:not(.result-card--skeleton)').count()) >= 3 && !(await p.isVisible('#consent-overlay:not(.hidden)'))) break;
  await p.waitForTimeout(500);
}
await p.waitForTimeout(1500);
console.log('heading', await p.textContent('#results-heading'), '|', await p.textContent('#results-subline'));
console.log('cards', await p.locator('.result-card').count(), 'links', await p.locator('.card-link').count());
await p.screenshot({ path: OUT + 'results-390.png', fullPage: true });
console.log('errors', errs.slice(0, 10));
await b.close();
