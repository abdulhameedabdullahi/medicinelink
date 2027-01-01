import { chromium } from 'playwright-core';
const OUT = 'C:/Users/AS/AppData/Local/Temp/claude/s/905761017062/scratchpad/shots/';
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const p = await ctx.newPage();
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
await p.goto('http://localhost:8012/fatimas-chemist/');
await p.waitForTimeout(2500);
const qs = ['How many medicines do you have?', 'Do you have paracetamool?', 'When do you open?', 'What can I take instead of amlodipine?', 'Do you have unobtainium 5 mg?', 'Do you have amlodipin 5mg?'];
for (const q of qs) {
  const before = await p.locator('.chat-msg--bot').count();
  await p.fill('[data-agent-check="input"]', q);
  await p.click('[data-agent-check="send"]');
  for (let i = 0; i < 60; i++) { await p.waitForTimeout(500); const n = await p.locator('.chat-msg--bot').count(); if (n > before && !(await p.locator('.chat-msg--bot').last().locator('.chat-wait').count())) break; }
  const last = p.locator('.chat-msg--bot').last();
  console.log('Q:', q, '\n  A:', (await last.innerText()).replace(/\s+/g, ' ').slice(0, 260));
}
await p.screenshot({ path: OUT + 'pharmacy-chat-390.png', fullPage: true });
const trace = await p.evaluate(() => (window.__mlNotes || []).length);
await p.goto('http://localhost:8012/fatimas-chemist/dashboard.html');
await p.waitForTimeout(2500);
console.log('dash visible', await p.isVisible('#dash'), 'pending', await p.textContent('#pending-count'));
await p.screenshot({ path: OUT + 'dash-requests-390.png', fullPage: true });
await p.click('#tab-stock');
await p.setInputFiles('#stock-file', 'tests/fixtures/stock-excel.xlsx');
await p.waitForTimeout(1000);
console.log('check:', await p.textContent('#check-title'), '| errors:', await p.locator('#check-errors li').count());
await p.screenshot({ path: OUT + 'dash-stock-390.png', fullPage: true });
if (!(await p.isDisabled('#btn-publish'))) { await p.click('#btn-publish'); await p.waitForTimeout(1500); }
console.log('publish:', await p.textContent('#publish-status'), '|', await p.textContent('#stock-current'));
await p.click('#tab-listing');
await p.waitForTimeout(500);
await p.screenshot({ path: OUT + 'dash-listing-390.png', fullPage: true });
const pub = await (await fetch('http://localhost:8787/api/pharmacies/fatimas-chemist/stock', { headers: { Origin: 'http://localhost:8000' } })).json();
console.log('worker has', pub.stock?.items?.length, 'items, updated', pub.stock?.last_updated);
// reset
await p.click('#tab-stock'); await p.click('#btn-reset-stock'); await p.waitForTimeout(800);
console.log('after reset:', await p.textContent('#stock-current'));
console.log('errors', errs.slice(0, 12));
await b.close();
