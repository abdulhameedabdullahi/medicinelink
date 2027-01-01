#!/usr/bin/env node
/**
 * check-live.mjs: the official Stage 1 check on the LIVE sites, one PASS/FAIL line each.
 *
 *   npm run check:live                 the patient app, the checker and one pharmacy per place
 *   npm run check:live -- --files-only only the published files: no page check, no model use
 *   npm run check:live -- <url> …      just these sites
 *
 * Runs conformance/check_site.mjs from cognizant-ai-labs/agentic-web (../agentic-web, or
 * AGENTIC_WEB=<path>), one site at a time. Each full check makes ONE real model request
 * through our router (the sites pay for their model), so a full run uses 6 of the day's
 * free requests. The full output goes to audit/live-check-YYYY-MM-DD.txt.
 * Exit code 1 when any site does not PASS.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AW = path.resolve(process.env.AGENTIC_WEB || path.join(ROOT, '..', 'agentic-web'));
const CHECK = path.join(AW, 'conformance', 'check_site.mjs');

export const LIVE_SITES = [
  'https://medicinelink.netlify.app/',
  'https://ml-checker.netlify.app/',
  'https://ml-pharmacies-abuja.netlify.app/wuse-corner-pharmacy/',
  'https://ml-pharmacies-kano.netlify.app/fatimas-chemist/',
  'https://ml-pharmacies-kaduna.netlify.app/kawo-junction-pharmacy/',
  'https://ml-pharmacies-lagos.netlify.app/ikeja-crossroads-chemist/',
];

/** The verdict in check_site's output: its "Result:" line, else the exit code. */
export function verdict(out, code) {
  const m = out.match(/^Result: (PASS|FAIL)[^\n]*/m);
  if (m) return { pass: m[1] === 'PASS', line: m[0] };
  return { pass: false, line: `no result line (exit ${code})` };
}

const counts = (out) => ({
  fail: (out.match(/^\s*FAIL\b/gm) || []).length,
  warn: (out.match(/^\s*WARN\b/gm) || []).length,
});

function run(url, extra) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CHECK, url, ...extra], { cwd: AW, env: process.env });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ out, code }));
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (!fs.existsSync(CHECK)) {
    console.error(`check_site.mjs not found at ${CHECK}.\nClone https://github.com/cognizant-ai-labs/agentic-web next to this repo, or set AGENTIC_WEB.`);
    process.exit(2);
  }
  const args = process.argv.slice(2);
  const extra = args.filter((a) => a.startsWith('--'));
  const urls = args.filter((a) => !a.startsWith('--'));
  const sites = urls.length ? urls : LIVE_SITES;
  const day = new Date().toISOString().slice(0, 10);
  const logFile = path.join(ROOT, 'audit', `live-check-${day}.txt`);
  let log = `Live Stage 1 check, ${new Date().toISOString()}\nchecker: ${AW}\noptions: ${extra.join(' ') || '(full check: files and page, one real model request per site)'}\n`;
  let allPass = true;
  for (const url of sites) {
    const started = Date.now();
    const { out, code } = await run(url, extra);
    const v = verdict(out, code);
    const c = counts(out);
    allPass &&= v.pass;
    const line = `${v.pass ? 'PASS' : 'FAIL'}  ${url}  (${c.fail} fail, ${c.warn} warn, ${Math.round((Date.now() - started) / 1000)} s)`;
    console.log(line);
    log += `\n${'='.repeat(78)}\n${line}\n${v.line}\n${'='.repeat(78)}\n${out}\n`;
  }
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.writeFileSync(logFile, log);
  console.log(`\n${allPass ? 'All sites PASS.' : 'Some sites did not PASS.'} Full output: ${path.relative(ROOT, logFile)}`);
  process.exit(allPass ? 0 : 1);
}
