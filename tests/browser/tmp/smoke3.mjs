import { chromium } from 'playwright-core';
const OUT = 'C:/Users/AS/AppData/Local/Temp/claude/s/905761017062/scratchpad/shots/';
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errs = [];
p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
p.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
await p.goto('http://localhost:8012/fatimas-chemist/');
await p.waitForTimeout(2500);
for (const q of process.argv.slice(2)) {
  const before = await p.locator('.chat-msg--bot').count();
  await p.fill('[data-agent-check="input"]', q);
  await p.click('[data-agent-check="send"]');
  for (let i = 0; i < 60; i++) { await p.waitForTimeout(500); if ((await p.locator('.chat-msg--bot').count()) > before && !(await p.locator('.chat-msg--bot').last().locator('.chat-wait').count())) break; }
  console.log('Q:', q, '\n  A:', (await p.locator('.chat-msg--bot').last().innerText()).replace(/\s+/g, ' ').slice(0, 240));
}
await p.screenshot({ path: OUT + 'pharmacy-chat-390.png', fullPage: false });
console.log('errors', errs);
await b.close();
