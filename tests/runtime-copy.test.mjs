import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { copyRuntime, checkRuntime, SOURCE, ROOT } from '../scripts/runtime-copy.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'rtcopy-'));
const cli = (...args) =>
  spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'runtime-copy.mjs'), ...args], { encoding: 'utf8' });

test('copyRuntime produces a copy that passes checkRuntime', () => {
  const d = path.join(tmp(), 'runtime');
  copyRuntime(d);
  assert.deepEqual(checkRuntime(d), { ok: true, missing: [], extra: [], different: [] });
});

test('checkRuntime reports missing, extra and different files', () => {
  const d = path.join(tmp(), 'runtime');
  copyRuntime(d);
  const files = fs.readdirSync(SOURCE, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name);
  assert.ok(files.length >= 2);
  fs.rmSync(path.join(d, files[0]));
  fs.appendFileSync(path.join(d, files[1]), ' ');
  fs.writeFileSync(path.join(d, 'extra.txt'), 'x');
  const r = checkRuntime(d);
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing, [files[0]]);
  assert.deepEqual(r.different, [files[1]]);
  assert.deepEqual(r.extra, ['extra.txt']);
});

test('copyRuntime removes extra files in dest', () => {
  const d = path.join(tmp(), 'runtime');
  copyRuntime(d);
  fs.writeFileSync(path.join(d, 'extra.txt'), 'x');
  copyRuntime(d);
  assert.equal(checkRuntime(d).ok, true);
});

test('checkRuntime fails for a nonexistent dest', () => {
  assert.equal(checkRuntime(path.join(tmp(), 'nope')).ok, false);
});

test('CLI exits 0 for a good copy and 1 for a bad one', () => {
  const d = path.join(tmp(), 'runtime');
  copyRuntime(d);
  assert.equal(cli(d).status, 0);
  fs.writeFileSync(path.join(d, 'extra.txt'), 'x');
  const r = cli(d);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /extra\s+extra\.txt/);
});
