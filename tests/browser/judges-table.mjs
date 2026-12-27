// Prints the per-host request table for each judges.html key-routing run.
// Usage: node tests/browser/judges-table.mjs   (after phase0-key-leak.mjs runs into audit/judges/<preset>)
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(process.argv[2] || 'audit/judges');
for (const p of fs.readdirSync(dir).sort()) {
  const file = path.join(dir, p, 'report.json');
  if (!fs.existsSync(file)) continue;
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  console.log(`\n### ${r.preset} → ${r.providerHost}   test: "${r.testResult}"   consent prompts: ${r.consentPrompts.length}   leaks: ${r.leaks.length}   cookies with key: ${r.other.cookiesWithKey.length}`);
  console.log('| host | requests | carrying key | with Authorization |');
  console.log('|---|---|---|---|');
  for (const [h, v] of Object.entries(r.byHost)) console.log(`| ${h} | ${v.requests} | ${v.withSentinel} | ${v.withAuthorization} |`);
}
