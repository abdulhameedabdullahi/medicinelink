// pharmacy-kit/build.js: one hosting site per place, five pharmacies at their own base
// paths, sharing one runtime/, brand/ and data/. Built from a copy of a place, so the real
// pharmacy-kit/places is never changed by a test.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkRuntime, ROOT } from '../scripts/runtime-copy.mjs';

const BUILD = path.join(ROOT, 'pharmacy-kit', 'build.js');
const PLACES = path.join(ROOT, 'pharmacy-kit', 'places');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mlbuild-'));
const build = (...args) => spawnSync(process.execPath, [BUILD, ...args], { encoding: 'utf8' });

/** A places folder holding only Kano, with profile overrides for one pharmacy. */
function makePlaces(root, slug = 'fatimas-chemist', overrides = {}) {
  const dir = path.join(root, 'places');
  fs.cpSync(path.join(PLACES, 'kano'), path.join(dir, 'kano'), { recursive: true });
  const all = JSON.parse(fs.readFileSync(path.join(PLACES, 'places.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'places.json'), JSON.stringify({ ...all, places: all.places.filter((p) => p.id === 'kano') }));
  const file = path.join(dir, 'kano', slug, 'profile.json');
  fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...overrides }));
  return dir;
}

test('a quote in the name keeps JSON valid and HTML escaped', () => {
  const root = tmp();
  const places = makePlaces(root, 'fatimas-chemist', { name: 'Ade "Best" Chemist' });
  const out = path.join(root, 'out');
  const r = build('--places', places, '--out', out);
  assert.equal(r.status, 0, r.stderr);
  const d = path.join(out, 'kano', 'fatimas-chemist');
  const manifest = JSON.parse(fs.readFileSync(path.join(d, 'agent-manifest.json'), 'utf8'));
  assert.match(manifest.brand, /^Ade "Best" Chemist/);
  JSON.parse(fs.readFileSync(path.join(d, 'pharmacy.network.json'), 'utf8'));
  const html = fs.readFileSync(path.join(d, 'index.html'), 'utf8');
  assert.ok(html.includes('Ade &quot;Best&quot; Chemist'));
  assert.ok(!html.includes('Ade "Best"'));
  assert.ok(!html.includes('{{'));
});

test('HTML in the address is escaped; apostrophes are not', () => {
  const root = tmp();
  const places = makePlaces(root, 'fatimas-chemist', { address: '1 <b>Main</b> & Sons St (demo)' });
  const out = path.join(root, 'out');
  assert.equal(build('--places', places, '--out', out).status, 0);
  const html = fs.readFileSync(path.join(out, 'kano', 'fatimas-chemist', 'index.html'), 'utf8');
  assert.ok(html.includes('1 &lt;b&gt;Main&lt;/b&gt; &amp; Sons St'));
  assert.ok(!html.includes('<b>Main</b>'));
  assert.ok(html.includes("Fatima's Chemist"));
});

test('accent colour: a dark one is used, a light one falls back to the brand green', () => {
  const root = tmp();
  const places = makePlaces(root, 'fatimas-chemist', { accent: '#7c3aed' });
  const p2 = path.join(places, 'kano', 'unity-pharmacy', 'profile.json');
  fs.writeFileSync(p2, JSON.stringify({ ...JSON.parse(fs.readFileSync(p2, 'utf8')), accent: '#FFE680' }));
  const out = path.join(root, 'out');
  assert.equal(build('--places', places, '--out', out).status, 0);
  const a = fs.readFileSync(path.join(out, 'kano', 'fatimas-chemist', 'index.html'), 'utf8');
  assert.ok(a.includes('--ph-accent: #7C3AED'));
  const b = fs.readFileSync(path.join(out, 'kano', 'unity-pharmacy', 'index.html'), 'utf8');
  assert.ok(b.includes('--ph-accent: #177A3E'));
  assert.ok(!b.includes('ACCENT_OVERRIDE') && !b.includes('{{'));
});

test('--out writes <dir>/<place>/<slug>, one shared runtime, and clears stale files', () => {
  const root = tmp();
  const places = makePlaces(root);
  const out = path.join(root, 'out');
  fs.mkdirSync(path.join(out, 'kano'), { recursive: true });
  fs.writeFileSync(path.join(out, 'kano', 'stale.txt'), 'old');
  assert.equal(build('--places', places, '--out', out).status, 0);
  const host = path.join(out, 'kano');
  assert.ok(!fs.existsSync(path.join(host, 'stale.txt')));
  assert.ok(checkRuntime(path.join(host, 'runtime')).ok);
  assert.ok(fs.existsSync(path.join(host, 'brand', 'tokens.css')));
  assert.ok(fs.existsSync(path.join(host, 'data', 'medicine-names.json')));
  assert.match(fs.readFileSync(path.join(host, '_redirects'), 'utf8'), /\/:slug\/runtime\/\*\s+\/runtime\/:splat\s+200/);
  const slugs = fs.readdirSync(host).filter((f) => fs.existsSync(path.join(host, f, 'agent-manifest.json')));
  assert.equal(slugs.length, 5);
  for (const s of slugs) {
    const d = path.join(host, s);
    for (const f of ['index.html', 'dashboard.html', 'stock.json', 'profile.json', 'pharmacy.network.json', 'agent-mcp.json', 'templates/stock-template.csv', 'templates/stock-template.xlsx']) {
      assert.ok(fs.existsSync(path.join(d, f)), `${s}/${f}`);
    }
    assert.ok(!fs.existsSync(path.join(d, 'runtime')), `${s} has no runtime copy of its own`);
    const stock = JSON.parse(fs.readFileSync(path.join(d, 'stock.json'), 'utf8'));
    assert.ok(stock.items.length >= 40 && stock.items.length <= 80, `${s}: ${stock.items.length} items`);
  }
  // A test build from another directory never rewrites the worker's directory or the patient app.
  const gen = fs.readFileSync(path.join(ROOT, 'router', 'src', 'pharmacies.gen.js'), 'utf8');
  assert.ok(gen.includes('wuse-corner-pharmacy'));
});

test('build refuses an output folder inside patient-app/runtime', () => {
  const root = tmp();
  const places = makePlaces(root);
  const bad = path.join(ROOT, 'patient-app', 'runtime', 'should-not-exist');
  const r = build('--places', places, '--out', bad);
  assert.notEqual(r.status, 0);
  assert.ok(!fs.existsSync(bad));
});

test('the built hosting sites: 20 pharmacies, every file filled in, sample data labelled', () => {
  const hosts = path.join(ROOT, 'pharmacy-kit', 'hosts');
  let count = 0;
  for (const place of ['abuja', 'kano', 'kaduna', 'lagos']) {
    const host = path.join(hosts, place);
    for (const s of fs.readdirSync(host)) {
      const d = path.join(host, s);
      if (!fs.existsSync(path.join(d, 'profile.json'))) continue;
      count++;
      const profile = JSON.parse(fs.readFileSync(path.join(d, 'profile.json'), 'utf8'));
      assert.equal(profile.demo, true);
      assert.match(profile.address, /\(demo\)/);
      assert.match(profile.phone, /^\+234 000 000 00\d\d$/);
      for (const f of ['index.html', 'dashboard.html', 'agent-manifest.json']) {
        const text = fs.readFileSync(path.join(d, f), 'utf8');
        assert.ok(!/\{\{[A-Z_]+\}\}/.test(text), `${place}/${s}/${f} has a placeholder left`);
      }
      assert.match(fs.readFileSync(path.join(d, 'index.html'), 'utf8'), /Sample data/);
    }
  }
  assert.equal(count, 20);
});
