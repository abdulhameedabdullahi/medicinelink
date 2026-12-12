import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkRuntime, ROOT } from '../scripts/runtime-copy.mjs';

const BUILD = path.join(ROOT, 'pharmacy-kit', 'build.js');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mlbuild-'));
const build = (...args) => spawnSync(process.execPath, [BUILD, ...args], { encoding: 'utf8' });

/** Make a site folder (profile + stock.csv copied from pharmacy-1) with profile overrides. */
function makeSite(root, id, overrides) {
  const src = path.join(ROOT, 'pharmacy-kit', 'sites', 'pharmacy-1');
  const dir = path.join(root, id);
  fs.mkdirSync(dir, { recursive: true });
  const profile = { ...JSON.parse(fs.readFileSync(path.join(src, 'profile.json'), 'utf8')), id, ...overrides };
  fs.writeFileSync(path.join(dir, 'profile.json'), JSON.stringify(profile));
  fs.copyFileSync(path.join(src, 'stock.csv'), path.join(dir, 'stock.csv'));
  return dir;
}

test('a quote in the name keeps JSON valid and HTML escaped', () => {
  const root = tmp();
  const site = makeSite(root, 'quote-site', { name: 'Ade "Best" Chemist', brand_color_hover: undefined });
  const out = path.join(root, 'out');
  const r = build(site, '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const d = path.join(out, 'quote-site');
  const manifest = JSON.parse(fs.readFileSync(path.join(d, 'agent-manifest.json'), 'utf8'));
  assert.equal(manifest.brand, 'Ade "Best" Chemist Assistant');
  JSON.parse(fs.readFileSync(path.join(d, 'pharmacy.network.json'), 'utf8'));
  const html = fs.readFileSync(path.join(d, 'index.html'), 'utf8');
  assert.ok(html.includes('Ade &quot;Best&quot; Chemist'));
  assert.ok(!html.includes('Ade "Best"'));
  assert.ok(!html.includes('{{'));
});

test('HTML in the address is escaped; apostrophes are not', () => {
  const root = tmp();
  const site = makeSite(root, 'html-site', { name: "Fatima's Chemist", address: '1 <b>Main</b> & Sons St' });
  const out = path.join(root, 'out');
  assert.equal(build(site, '--out', out).status, 0);
  const html = fs.readFileSync(path.join(out, 'html-site', 'index.html'), 'utf8');
  assert.ok(html.includes('1 &lt;b&gt;Main&lt;/b&gt; &amp; Sons St'));
  assert.ok(!html.includes('<b>Main</b>'));
  assert.ok(html.includes("Fatima's Chemist"));
});

test('accent override line is removed without brand_color_hover and written with it', () => {
  const root = tmp();
  const plain = makeSite(root, 'plain', { brand_color_hover: undefined });
  const accent = makeSite(root, 'accent', { name: 'Unity Pharmacy', brand_color: '#7c3aed', brand_color_hover: '#6D28D9' });
  const out = path.join(root, 'out');
  assert.equal(build(plain, accent, '--out', out).status, 0);
  const a = fs.readFileSync(path.join(out, 'plain', 'index.html'), 'utf8');
  assert.ok(!a.includes('ml-accent:') && !a.includes('ACCENT_OVERRIDE'));
  assert.ok(/<meta name="theme-color"[^>]*>\r?\n  <link rel="icon"/.test(a));
  const b = fs.readFileSync(path.join(out, 'accent', 'index.html'), 'utf8');
  assert.ok(b.includes('<!-- Unity Pharmacy accent override -->\n  <style>:root { --ml-accent: #7C3AED; --ml-accent-hover: #6D28D9; }</style>'));
});

test('--out writes <dir>/<site-id>, copies runtime and brand, clears stale files', () => {
  const root = tmp();
  const site = makeSite(root, 'out-site', {});
  const out = path.join(root, 'out');
  fs.mkdirSync(path.join(out, 'out-site'), { recursive: true });
  fs.writeFileSync(path.join(out, 'out-site', 'stale.txt'), 'old');
  assert.equal(build(site, '--out', out).status, 0);
  const d = path.join(out, 'out-site');
  assert.ok(!fs.existsSync(path.join(d, 'stale.txt')));
  assert.ok(!fs.existsSync(path.join(site, 'dist')));
  assert.ok(checkRuntime(path.join(d, 'runtime')).ok);
  assert.ok(fs.existsSync(path.join(d, 'brand', 'tokens.css')));
  assert.ok(fs.existsSync(path.join(d, 'stock.json')));
  assert.ok(fs.existsSync(path.join(d, 'profile.json')));
});

test('build refuses an output folder inside patient-app/runtime', () => {
  const root = tmp();
  const site = makeSite(root, 'guard-site', {});
  const bad = path.join(ROOT, 'patient-app', 'runtime', 'should-not-exist');
  const r = build(site, '--out', bad);
  assert.notEqual(r.status, 0);
  assert.ok(!fs.existsSync(bad));
});
