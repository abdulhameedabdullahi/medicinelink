// Every demo pharmacy's name is shown with "(demo)" after it (shared/brand/demo-label.js
// and the pharmacy build). The browser test (tests/browser/hold-e2e.mjs) checks the
// rendered pages; these check the pieces without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_NAMES } from '../shared/brand/demo-names.js';
import { labelText, unlabelledNames } from '../shared/brand/demo-label.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const directory = JSON.parse(fs.readFileSync(path.join(ROOT, 'pharmacy-kit/places/places.json'), 'utf8'));
const pharmacies = directory.places.flatMap((pl) => pl.pharmacies.map((p) => ({ ...p, place: pl.id })));

test('the name list is every pharmacy in the data, and every one is a demo', () => {
  assert.deepEqual([...DEMO_NAMES].sort(), pharmacies.map((p) => p.name).sort());
  assert.equal(DEMO_NAMES.length, 20);
  for (const p of pharmacies) {
    const profile = JSON.parse(fs.readFileSync(path.join(ROOT, 'pharmacy-kit/places', p.place, p.id, 'profile.json'), 'utf8'));
    assert.equal(profile.demo, true, p.id);
    assert.equal(profile.demo_label, '(demo)', p.id);
  }
});

test('labelText adds "(demo)" once, after each name, with straight or curly apostrophes', () => {
  assert.equal(labelText("Yes, Fatima's Chemist has it."), "Yes, Fatima's Chemist (demo) has it.");
  assert.equal(labelText('Yes, Fatima’s Chemist has it.'), 'Yes, Fatima’s Chemist (demo) has it.');
  assert.equal(labelText('Unity Pharmacy (demo) and Al-Hasan Pharmacy'), 'Unity Pharmacy (demo) and Al-Hasan Pharmacy (demo)');
  assert.equal(labelText(labelText('Tarauni Care Chemist')), 'Tarauni Care Chemist (demo)', 'never twice');
  assert.equal(labelText('No pharmacy named here'), 'No pharmacy named here');
});

test('unlabelledNames finds names shown without the label', () => {
  assert.deepEqual(unlabelledNames('Ask Fatima\'s Chemist (demo)? Then Unity Pharmacy.'), ['Unity Pharmacy']);
  assert.deepEqual(unlabelledNames('Al-Hasan Pharmacy\n(demo)'), []);
});

test('all 20 built pharmacy pages show the label in the heading and title; data and prompts keep the plain name', () => {
  for (const p of pharmacies) {
    const dir = path.join(ROOT, 'pharmacy-kit/hosts', p.place, p.id);
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    const esc = p.name.replace(/&/g, '&amp;');
    const escRe = esc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(html, new RegExp(`<h1>${escRe} <span class="ml-demo-tag">\\(demo\\)</span></h1>`), `${p.id}: heading`);
    assert.match(html, new RegExp(`<title>${escRe} \\(demo\\)`), `${p.id}: title`);
    assert.match(html, /src="brand\/demo-label\.js"/, `${p.id}: labels names rendered later`);
    const dash = fs.readFileSync(path.join(dir, 'dashboard.html'), 'utf8');
    assert.match(dash, new RegExp(`<title>[^<]*${escRe} \\(demo\\)`), `${p.id}: dashboard title`);
    for (const f of ['pharmacy.network.json', 'agent-manifest.json', 'profile.json']) {
      assert.doesNotMatch(fs.readFileSync(path.join(dir, f), 'utf8'), /Pharmacy \(demo\)|Chemist \(demo\)/, `${p.id}/${f}: no label in data or prompts`);
    }
  }
  for (const pl of directory.places) {
    const host = fs.readFileSync(path.join(ROOT, 'pharmacy-kit/hosts', pl.id, 'index.html'), 'utf8');
    for (const p of pl.pharmacies) assert.ok(host.includes(`<span class="ml-demo-tag">(demo)</span>`), `${pl.id} list`);
  }
});

test('the patient app loads the labeller on its pages', () => {
  for (const f of ['index.html', 'about.html', '404.html']) {
    assert.match(fs.readFileSync(path.join(ROOT, 'patient-app', f), 'utf8'), /src="brand\/demo-label\.js"/, f);
  }
});
