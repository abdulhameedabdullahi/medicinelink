#!/usr/bin/env node
/**
 * AgentLens CLI
 *
 * Usage:
 *   npx agentlens <site-url>           # scan a live URL
 *   node src/cli.js <site-url>         # same
 *   node src/cli.js --fixtures <dir>   # scan a local fixture directory
 *   node src/cli.js --ci <url> [url…]  # CI mode: exit 1 on any fail
 *   node src/cli.js --json <url>       # output as JSON
 *   --own-origin <url> (repeatable)    # hosts you control; AL-4d fails if byok_router points at one
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAllChecks } from './checks.js';
import { formatReport, summarize } from './report.js';

async function fetchText(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json,*/*' } });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.text();
}

async function scanUrl(url, opts = {}) {
  const base = url.endsWith('/') ? url.slice(0, -1) : url;
  let manifestText = null;
  const networks = {};

  try {
    manifestText = await fetchText(`${base}/agent-manifest.json`);
    const manifest = JSON.parse(manifestText);
    for (const net of manifest.networks ?? []) {
      try {
        networks[net.hocon] = await fetchText(`${base}/${net.hocon}`);
      } catch (e) {
        networks[net.hocon] = null;
        console.error(`  Could not fetch ${net.hocon}: ${e.message}`);
      }
    }
  } catch (e) {
    console.error(`  Could not fetch manifest: ${e.message}`);
  }

  const results = await runAllChecks(base, { manifestText, networks }, opts);
  return { url: base, results };
}

async function scanFixture(dir, opts = {}) {
  const absDir = resolve(dir);
  const manifestPath = join(absDir, 'agent-manifest.json');

  let manifestText = null;
  const networks = {};

  if (existsSync(manifestPath)) {
    manifestText = readFileSync(manifestPath, 'utf-8');
    try {
      const manifest = JSON.parse(manifestText);
      for (const net of manifest.networks ?? []) {
        const p = join(absDir, net.hocon);
        if (existsSync(p)) networks[net.hocon] = readFileSync(p, 'utf-8');
        else networks[net.hocon] = null;
      }
    } catch {}
  }

  const results = await runAllChecks(`file://${absDir}`, { manifestText, networks }, opts);
  return { url: `fixture:${dir}`, results };
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length) {
    console.error('Usage: agentlens <url>  |  --fixtures <dir>  |  --ci <url…>  |  --json <url>');
    process.exit(1);
  }

  const isCI = args.includes('--ci');
  const isJson = args.includes('--json');
  const isFixtures = args.includes('--fixtures');
  const ownOrigins = [];
  const targets = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--own-origin') { ownOrigins.push(args[++i]); continue; }
    if (!args[i].startsWith('--')) targets.push(args[i]);
  }
  const opts = { ownOrigins };

  if (!targets.length) { console.error('No target URL or directory provided.'); process.exit(1); }

  let anyFail = false;

  for (const target of targets) {
    let result;
    if (isFixtures || existsSync(resolve(target))) {
      result = await scanFixture(target, opts);
    } else {
      result = await scanUrl(target, opts);
    }

    console.log(formatReport(result.url, result.results, { color: !isCI, json: isJson }));

    const { fail } = summarize(result.results);
    if (fail) anyFail = true;
  }

  if (isCI && anyFail) process.exit(1);
}

main().catch(e => { console.error(e.message); process.exit(1); });
