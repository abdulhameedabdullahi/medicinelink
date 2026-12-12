import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { diffDirs } from '../scripts/diff-dist.mjs';

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../scripts/diff-dist.mjs');

function mk(files) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'diffdist-'));
  for (const [f, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true });
    fs.writeFileSync(path.join(d, f), c);
  }
  return d;
}

test('folder against itself has 0 differences', () => {
  const a = mk({ 'index.html': 'x', 'sub/a.js': 'y' });
  assert.deepEqual(diffDirs(a, a), []);
  const out = execFileSync('node', [script, a, a]).toString();
  assert.match(out, /^0 differences/m);
});

test('stock.json last_updated is ignored, other fields are not', () => {
  const a = mk({ 'stock.json': JSON.stringify({ last_updated: '1', items: [1] }) });
  const b = mk({ 'stock.json': JSON.stringify({ last_updated: '2', items: [1] }) });
  const c = mk({ 'stock.json': JSON.stringify({ last_updated: '1', items: [2] }) });
  assert.deepEqual(diffDirs(a, b), []);
  assert.deepEqual(diffDirs(a, c), ['different: stock.json']);
});

test('reports missing, extra and changed files', () => {
  const a = mk({ 'one.txt': '1', 'same.txt': 'a', 'n/x.txt': 'p' });
  const b = mk({ 'two.txt': '2', 'same.txt': 'b', 'n/x.txt': 'p' });
  assert.deepEqual(diffDirs(a, b), ['only in a: one.txt', 'only in b: two.txt', 'different: same.txt']);
});

test('last_updated difference in other files still counts', () => {
  const a = mk({ 'other.json': '{"last_updated":"1"}' });
  const b = mk({ 'other.json': '{"last_updated":"2"}' });
  assert.deepEqual(diffDirs(a, b), ['different: other.json']);
});
