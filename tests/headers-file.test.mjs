// Cloudflare Pages _headers: the same headers as each site's netlify.toml, and no live file
// still pointing at our old Netlify addresses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseNetlifyHeaders, headersFromNetlify, SITES } from '../scripts/headers-file.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const TOML = `# comment
[[headers]]
  for = "/bridge/*"
  [headers.values]
    Access-Control-Allow-Origin = "*"
    Content-Security-Policy = "default-src 'self'; connect-src 'self'"
[[headers]]
  for = "/judges.html"
  [headers.values]
    X-Robots-Tag = "noindex, nofollow"
[[headers]]
  for = "/*"
  [headers.values]
    Content-Security-Policy = "default-src 'self'; frame-src 'self'"
    X-Content-Type-Options = "nosniff"
`;

test('parses every [[headers]] rule with its values', () => {
  const rules = parseNetlifyHeaders(TOML);
  assert.deepEqual(rules.map((r) => r.path), ['/bridge/*', '/judges.html', '/*']);
  assert.deepEqual(rules[0].values, [['Access-Control-Allow-Origin', '*'], ['Content-Security-Policy', "default-src 'self'; connect-src 'self'"]]);
});

// What Cloudflare Pages sends, as its asset server does it (wrangler 3, attachHeaders): its
// defaults, then every matching rule in file order; in each rule, detaches first, then
// values (a header already set by an earlier rule is appended, so sent twice).
function pagesHeaders(headersText, path) {
  const h = [['access-control-allow-origin', '*'], ['referrer-policy', 'strict-origin-when-cross-origin'], ['x-content-type-options', 'nosniff']];
  const setByRule = new Set();
  const rules = headersText.split(/\n\s*\n/).map((b) => b.split('\n').filter((l) => l && !l.startsWith('#'))).filter((b) => b.length);
  for (const [pattern, ...lines] of rules) {
    const re = new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
    if (!re.test(path)) continue;
    for (const l of lines) {
      const d = l.match(/^\s+!\s*(\S+)$/);
      if (d) for (let i = h.length - 1; i >= 0; i--) if (h[i][0] === d[1].toLowerCase()) h.splice(i, 1);
    }
    for (const l of lines) {
      const m = l.match(/^\s+([A-Za-z0-9-]+):\s*(.*)$/);
      if (!m) continue;
      const k = m[1].toLowerCase();
      if (!setByRule.has(k)) { for (let i = h.length - 1; i >= 0; i--) if (h[i][0] === k) h.splice(i, 1); setByRule.add(k); }
      h.push([k, m[2]]);
    }
  }
  return (name) => h.filter(([k]) => k === name.toLowerCase()).map(([, v]) => v);
}

test('the site-wide rule comes first and detaches Pages\' default Access-Control-Allow-Origin', () => {
  const out = headersFromNetlify(TOML);
  const blocks = out.split('\n\n').filter((b) => b.startsWith('/'));
  assert.ok(blocks[0].startsWith('/*\n  ! Access-Control-Allow-Origin\n'), blocks[0]);
});

test('a path rule that sets the site-wide CSP detaches it first, so only one CSP is sent', () => {
  const out = headersFromNetlify(TOML);
  const bridge = out.split('\n\n').find((b) => b.startsWith('/bridge/*'));
  assert.match(bridge, /^\/bridge\/\*\n {2}! Content-Security-Policy\n/);
  const at = pagesHeaders(out, '/bridge/action-bridge');
  assert.deepEqual(at('content-security-policy'), ["default-src 'self'; connect-src 'self'"]);
  assert.deepEqual(at('access-control-allow-origin'), ['*']);
  const page = pagesHeaders(out, '/index.html');
  assert.deepEqual(page('content-security-policy'), ["default-src 'self'; frame-src 'self'"]);
  assert.deepEqual(page('access-control-allow-origin'), [], 'no CORS on ordinary pages, as on Netlify');
});

test('an exact .html rule is written for /page too (Pages serves /page.html there)', () => {
  const out = headersFromNetlify(TOML);
  assert.match(out, /^\/judges\.html\n {2}X-Robots-Tag: noindex, nofollow$/m);
  assert.match(out, /^\/judges\n {2}X-Robots-Tag: noindex, nofollow$/m);
});

test('every site _headers is up to date with its netlify.toml', () => {
  for (const dir of SITES) {
    assert.equal(read(`${dir}/_headers`), headersFromNetlify(read(`${dir}/netlify.toml`), { source: `${dir}/netlify.toml` }), `${dir}/_headers: run node scripts/headers-file.mjs`);
  }
});

test('the headers that matter are all there', () => {
  const patient = read('patient-app/_headers');
  assert.match(patient, /frame-src 'self' https:\/\/montbaga\.github\.io[^\n]*https:\/\/ml-pharmacies-kano\.pages\.dev[^\n]*https:\/\/ml-checker\.pages\.dev/);
  assert.match(patient, /^\/agent-manifest\.json\n {2}Access-Control-Allow-Origin: \*/m);
  assert.match(patient, /^\/judges\n {2}X-Robots-Tag: noindex, nofollow/m);
  const agentlens = read('agentlens/web/_headers');
  assert.match(agentlens, /frame-ancestors 'none'/);
  assert.match(agentlens, /X-Frame-Options: DENY/);
  const checker = read('checker/_headers');
  assert.ok(!checker.includes('*.netlify.app'), 'the checker no longer allows every netlify.app site');
  assert.ok(!/^\/bridge\/\*[\s\S]*?frame-ancestors/m.test(checker.split('\n\n').find((b) => b.startsWith('/bridge/*'))), 'bridge pages stay frameable');
});

test('on every site, each path gets exactly the headers netlify.toml gave it', () => {
  const cases = [
    ['patient-app', '/', { csp: 1, acao: false }], ['patient-app', '/agent-manifest.json', { csp: 1, acao: true }],
    ['patient-app', '/judges', { csp: 1, acao: false, robots: true }],
    ['checker', '/', { csp: 1, acao: false }], ['checker', '/bridge/action-bridge', { csp: 1, acao: true, bridge: true }],
    ['checker', '/data/register.json', { csp: 1, acao: true }],
    ['agentlens/web', '/', { csp: 1, acao: false, xfo: true }],
    ['pharmacy-kit/hosts/kano', '/', { csp: 1, acao: false }],
    ['pharmacy-kit/hosts/kano', '/fatimas-chemist/', { csp: 1, acao: false }],
    ['pharmacy-kit/hosts/kano', '/fatimas-chemist/bridge/action-bridge', { csp: 1, acao: true, bridge: true }],
    ['pharmacy-kit/hosts/kano', '/fatimas-chemist/stock.json', { csp: 1, acao: true }],
    ['pharmacy-kit/hosts/kano', '/fatimas-chemist/runtime/actions.js', { csp: 1, acao: false }],
  ];
  for (const [dir, p, want] of cases) {
    const at = pagesHeaders(read(`${dir}/_headers`), p);
    const csp = at('content-security-policy');
    assert.equal(csp.length, want.csp, `${dir} ${p}: one CSP`);
    assert.equal(at('access-control-allow-origin').length > 0, want.acao, `${dir} ${p}: CORS`);
    if (want.bridge) assert.ok(!/frame-ancestors/.test(csp[0]) && !/frame-src/.test(csp[0]), `${dir} ${p}: the bridge's own CSP, frameable`);
    if (want.robots) assert.deepEqual(at('x-robots-tag'), ['noindex, nofollow']);
    if (want.xfo) assert.deepEqual(at('x-frame-options'), ['DENY']);
    assert.deepEqual(at('x-content-type-options'), ['nosniff'], `${dir} ${p}: nosniff`);
  }
});

test('each pharmacy host has _headers from build.js, matching its netlify.toml', () => {
  for (const place of ['abuja', 'kano', 'kaduna', 'lagos']) {
    const dir = `pharmacy-kit/hosts/${place}`;
    const h = read(`${dir}/_headers`);
    assert.equal(h, headersFromNetlify(read(`${dir}/netlify.toml`), { source: 'netlify.toml (pharmacy-kit/build.js)' }));
    assert.equal((h.match(/^\/[a-z-]+\/bridge\/\*$/gm) || []).length, 5, `${place}: five bridge rules`);
    assert.match(h, /^\/[a-z-]+\/stock\.json\n {2}Access-Control-Allow-Origin: \*/m);
    assert.match(read(`${dir}/_redirects`), /^\/:slug\/runtime\/\* {2}\/runtime\/:splat {2}200$/m);
  }
});

test('no live file points at our old Netlify addresses', () => {
  const OLD = /(?<![a-z0-9-])(medicinelink|ml-pharmacies-(abuja|kano|kaduna|lagos)|ml-checker|ml-agentlens)\.netlify\.app/;
  const files = [
    'patient-app/agent-manifest.json', 'patient-app/config.json', 'patient-app/links.json', 'patient-app/medicinelink.network.json',
    'patient-app/data/places.json', 'patient-app/_headers', 'checker/agent-manifest.json', 'checker/_headers', 'agentlens/web/_headers',
    'router/src/index.js', 'router/src/holds.js', 'router/src/pharmacies.gen.js', 'router/src/providers.js',
    'pharmacy-kit/template/bridge/bridge-actions.js', 'pharmacy-kit/hosts/kano/fatimas-chemist/bridge/bridge-actions.js',
    'pharmacy-kit/hosts/kano/fatimas-chemist/agent-manifest.json', 'pharmacy-kit/hosts/kano/_headers',
    'dev-server.mjs', 'scripts/check-live.mjs', 'scripts/conformance.mjs', 'package.json',
  ];
  for (const f of files) assert.ok(!OLD.test(read(f)), `${f} still names an old netlify.app address`);
});
