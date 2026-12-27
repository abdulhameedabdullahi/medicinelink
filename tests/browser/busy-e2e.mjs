// Live: patient-app search while the model route has no provider available.
// Needs `wrangler dev --port 8787` in router/ and ROUTER_LOCAL=http://localhost:8787 node dev-server.mjs.
// Expect: the results area shows the busy message, never "No results" or plumbing words.
import { chromium } from 'playwright-core';

const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BUSY = 'MedicineLink is very busy right now. Please try again in a few minutes.';
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const routerHits = [];
page.on('request', (r) => { if (r.url().includes(':8787')) routerHits.push(`${r.method()} ${r.url()} auth=${'authorization' in r.headers()}`); });
await page.goto('http://localhost:8000/');
await page.evaluate(() => localStorage.clear());
await page.reload();
await page.waitForFunction(() => !!window.__nsweb?.engine, null, { timeout: 20000 });
await page.fill('#search-input', 'Amlodipine 5 mg');
await page.press('#search-input', 'Enter');
await page.waitForFunction(() => !document.querySelector('.skeleton') && /busy|No results|couldn/i.test(document.querySelector('#results-section')?.innerText || ''), null, { timeout: 60000 }).catch(() => {});
const text = await page.$eval('#results-section', (e) => e.innerText);
await page.screenshot({ path: 'audit/no-key-ui/patient-busy.png', fullPage: true });
await browser.close();
const ok = text.includes(BUSY) && !/No results|\b(key|api|provider|router|model)\b/i.test(text);
console.log(`router requests: ${routerHits.length} (first: ${routerHits[0] || 'none'})`);
console.log(`results area: ${JSON.stringify(text.trim().slice(0, 200))}`);
console.log(ok ? 'PASS' : 'FAIL');
process.exit(ok ? 0 : 1);
