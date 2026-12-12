/**
 * diff-dist.mjs <a> <b> - compares two folders: file list, then content.
 * In stock.json files, only the `last_updated` field is ignored.
 * Prints one line per difference and a count. Exit 1 if any difference.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function listFiles(root, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listFiles(root, r));
    else if (e.isFile()) out.push(r);
  }
  return out.sort();
}

function stripTimestamp(value) {
  if (Array.isArray(value)) return value.map(stripTimestamp);
  if (value && typeof value === 'object') {
    const o = {};
    for (const k of Object.keys(value).sort()) {
      o[k] = k === 'last_updated' ? '<last_updated>' : stripTimestamp(value[k]);
    }
    return o;
  }
  return value;
}

function normalized(buf, rel) {
  if (path.posix.basename(rel) === 'stock.json') {
    try {
      return Buffer.from(JSON.stringify(stripTimestamp(JSON.parse(buf.toString('utf8')))));
    } catch {
      /* not valid JSON: compare raw bytes */
    }
  }
  return buf;
}

/** Returns an array of difference strings (empty when folders match). */
export function diffDirs(a, b) {
  const fa = listFiles(a);
  const fb = listFiles(b);
  const sa = new Set(fa);
  const sb = new Set(fb);
  const diffs = [];
  for (const f of fa) if (!sb.has(f)) diffs.push(`only in a: ${f}`);
  for (const f of fb) if (!sa.has(f)) diffs.push(`only in b: ${f}`);
  for (const f of fa) {
    if (!sb.has(f)) continue;
    const x = normalized(fs.readFileSync(path.join(a, f)), f);
    const y = normalized(fs.readFileSync(path.join(b, f)), f);
    if (!x.equals(y)) diffs.push(`different: ${f}`);
  }
  return diffs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [a, b] = process.argv.slice(2);
  if (!a || !b) {
    console.error('Usage: node scripts/diff-dist.mjs <a> <b>');
    process.exit(2);
  }
  const diffs = diffDirs(a, b);
  for (const d of diffs) console.log(d);
  console.log(`${diffs.length} difference${diffs.length === 1 ? '' : 's'}`);
  process.exit(diffs.length ? 1 : 0);
}
