#!/usr/bin/env node
/**
 * Runs the Open Agentic Web Challenge checks on every MedicineLink agent site.
 *
 *   node scripts/conformance.mjs            # local: starts dev-server.mjs, checks localhost
 *   node scripts/conformance.mjs --live     # the deployed https sites
 *   node scripts/conformance.mjs --only build,partner   # skip the slow page check
 *
 * Needs the cognizant-ai-labs/agentic-web repo: ../agentic-web, or AGENTIC_WEB=<path>.
 * Writes each run's full output to audit/conformance/<local|live>/ and prints a summary.
 * Exits 1 when any check fails.
 *
 * Checks, per the agentic-web README "Testing" section:
 *   build   skills/agentify-website/scripts/build_network.mjs <hocon> --check   (own files)
 *   partner skills/agentify-website/scripts/check_partner.mjs <network> --origin <patient app>
 *   site    conformance/check_site.mjs <site>/   (the Stage 1 test judges run)
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AW = path.resolve(process.env.AGENTIC_WEB || path.join(ROOT, '..', 'agentic-web'));

const SITES = [
  { id: 'patient-app', dir: 'patient-app', hocon: 'medicinelink.hocon', network: 'medicinelink',
    local: 'http://localhost:8000', live: 'https://medicinelink.netlify.app' },
  { id: 'pharmacy-1', dir: 'pharmacy-kit/sites/pharmacy-1/dist', hocon: 'pharmacy.hocon', network: 'pharmacy',
    local: 'http://localhost:8001', live: 'https://ml-pharmacy-1.netlify.app' },
  { id: 'pharmacy-2', dir: 'pharmacy-kit/sites/pharmacy-2/dist', hocon: 'pharmacy.hocon', network: 'pharmacy',
    local: 'http://localhost:8002', live: 'https://ml-pharmacy-2.netlify.app' },
  { id: 'pharmacy-3', dir: 'pharmacy-kit/sites/pharmacy-3/dist', hocon: 'pharmacy.hocon', network: 'pharmacy',
    local: 'http://localhost:8003', live: 'https://ml-pharmacy-3.netlify.app' },
  { id: 'checker', dir: 'checker', hocon: 'nafdac_checker.hocon', network: 'nafdac_checker',
    local: 'http://localhost:8004', live: 'https://ml-checker.netlify.app' },
];

const args = process.argv.slice(2);
const live = args.includes('--live');
const onlyArg = args.indexOf('--only');
const only = new Set(onlyArg >= 0 ? args[onlyArg + 1].split(',') : ['build', 'partner', 'site']);
const mode = live ? 'live' : 'local';
const outDir = path.join(ROOT, 'audit', 'conformance', mode);

function run(cmd, argv, { cwd = AW } = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, argv, { cwd, env: process.env });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => resolve({ code, out }));
  });
}

async function waitFor(url, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`${url} did not answer within ${ms} ms`);
}

/** The verdict a script printed: check_site's "Result:" line, else the exit code. */
function verdict(job, { code, out }) {
  const result = out.match(/^Result: (PASS|FAIL)[^\n]*/m);
  const warnings = (out.match(/^(WARNING:|WARN )/gm) || []).length;
  const errors = (out.match(/^(ERROR:|FAIL )/gm) || []).length;
  return {
    job, ok: code === 0, code, warnings, errors,
    line: result ? result[0] : (code === 0 ? 'exit 0' : `exit ${code}`),
  };
}

if (!fs.existsSync(path.join(AW, 'conformance', 'check_site.mjs'))) {
  console.error(`agentic-web not found at ${AW}. Clone cognizant-ai-labs/agentic-web there or set AGENTIC_WEB.`);
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

let server = null;
if (!live && (only.has('partner') || only.has('site'))) {
  server = spawn(process.execPath, [path.join(ROOT, 'dev-server.mjs')], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, SAME_ORIGIN_MODEL: '1' } });
  for (const s of SITES) await waitFor(`${s.local}/agent-manifest.json`);
}

const results = [];
async function job(name, cmd, argv) {
  const r = await run(cmd, argv);
  fs.writeFileSync(path.join(outDir, `${name}.txt`), `$ node ${argv.join(' ')}\n\n${r.out}\nEXIT ${r.code}\n`);
  const v = verdict(name, r);
  results.push(v);
  console.log(`${v.ok ? 'PASS' : 'FAIL'}  ${name.padEnd(24)} ${String(v.errors).padStart(2)} err ${String(v.warnings).padStart(2)} warn  ${v.line}`);
}

try {
  if (only.has('build')) {
    for (const s of SITES) {
      const hocon = path.join(ROOT, s.dir, s.hocon);
      await job(`build-${s.id}`, process.execPath, [
        'skills/agentify-website/scripts/build_network.mjs', hocon,
        '--manifest', path.join(ROOT, s.dir, 'agent-manifest.json'), '--check',
      ]);
    }
  }
  const patient = SITES[0][mode];
  if (only.has('partner')) {
    for (const s of SITES.slice(1)) {
      await job(`partner-${s.id}`, process.execPath, [
        'skills/agentify-website/scripts/check_partner.mjs', `${s[mode]}/${s.network}`, '--origin', patient,
      ]);
    }
  }
  if (only.has('site')) {
    // One at a time: each run starts its own Chrome and its own scripted model.
    for (const s of SITES) {
      await job(`site-${s.id}`, process.execPath, [
        'conformance/check_site.mjs', `${s[mode]}/`, ...(live ? [] : ['--local-site']),
      ]);
    }
  }
} finally {
  if (server) server.kill();
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed (${mode}). Full output: ${path.relative(ROOT, outDir)}/`);
process.exit(failed.length ? 1 : 0);
