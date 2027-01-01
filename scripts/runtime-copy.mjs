/**
 * runtime-copy.mjs — copy and verify patient-app/runtime in other sites.
 * Usage:
 *   node scripts/runtime-copy.mjs                 check every known copy
 *   node scripts/runtime-copy.mjs <dir> [<dir>…]  check the given copies
 *   node scripts/runtime-copy.mjs --copy <dir>    copy the runtime into <dir>
 * Exit code 1 on any missing, extra or different file.
 * The source folder is only ever read.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const SOURCE = path.join(ROOT, 'patient-app', 'runtime');

/** Map of relative posix path -> SHA-256 hex for every file under dir. */
function hashTree(dir) {
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) {
        const rel = path.relative(dir, p).split(path.sep).join('/');
        out.set(rel, crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'));
      }
    }
  };
  walk(dir);
  return out;
}

/** Make dest an exact copy of the source runtime (extra files in dest are removed). */
export function copyRuntime(dest, source = SOURCE) {
  const src = hashTree(source);
  if (src.size === 0) throw new Error(`Source runtime is empty or missing: ${source}`);
  fs.mkdirSync(dest, { recursive: true });
  for (const rel of src.keys()) {
    const to = path.join(dest, ...rel.split('/'));
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(source, ...rel.split('/')), to);
  }
  for (const rel of hashTree(dest).keys()) {
    if (!src.has(rel)) fs.rmSync(path.join(dest, ...rel.split('/')));
  }
}

/** Compare dest to the source runtime. Returns { ok, missing, extra, different }. */
export function checkRuntime(dest, source = SOURCE) {
  const src = hashTree(source);
  const got = hashTree(dest);
  const missing = [], extra = [], different = [];
  for (const [rel, h] of src) {
    if (!got.has(rel)) missing.push(rel);
    else if (got.get(rel) !== h) different.push(rel);
  }
  for (const rel of got.keys()) if (!src.has(rel)) extra.push(rel);
  return {
    ok: missing.length + extra.length + different.length === 0 && src.size > 0,
    missing: missing.sort(), extra: extra.sort(), different: different.sort(),
  };
}

function knownCopies() {
  const list = [];
  // Each pharmacy hosting site has one runtime, shared by its five pharmacies.
  const hosts = path.join(ROOT, 'pharmacy-kit', 'hosts');
  if (fs.existsSync(hosts)) {
    for (const e of fs.readdirSync(hosts, { withFileTypes: true })) {
      const d = path.join(hosts, e.name, 'runtime');
      if (e.isDirectory() && fs.existsSync(d)) list.push(d);
    }
  }
  const checker = path.join(ROOT, 'checker', 'runtime');
  if (fs.existsSync(checker)) list.push(checker);
  return list;
}

function main(argv) {
  if (argv[0] === '--copy') {
    if (!argv[1]) { console.error('Usage: --copy <dir>'); return 1; }
    copyRuntime(path.resolve(argv[1]));
    console.log(`copied runtime -> ${argv[1]}`);
    return 0;
  }
  const targets = argv.length ? argv.map((a) => path.resolve(a)) : knownCopies();
  if (targets.length === 0) { console.log('No runtime copies found.'); return 0; }
  let failed = false;
  for (const t of targets) {
    const r = checkRuntime(t);
    const rel = path.relative(ROOT, t) || t;
    if (r.ok) { console.log(`OK    ${rel}`); continue; }
    failed = true;
    console.log(`FAIL  ${rel}`);
    for (const f of r.missing) console.log(`  missing    ${f}`);
    for (const f of r.extra) console.log(`  extra      ${f}`);
    for (const f of r.different) console.log(`  different  ${f}`);
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
