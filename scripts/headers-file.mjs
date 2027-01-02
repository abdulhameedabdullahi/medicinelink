// Cloudflare Pages `_headers` from a site's netlify.toml, so both hosts send the same
// headers (the netlify.toml files stay, in case the sites go back to Netlify).
//
//   node scripts/headers-file.mjs            writes patient-app/_headers, checker/_headers,
//                                            agentlens/web/_headers (pharmacy hosts: build.js)
//   node scripts/headers-file.mjs --check    fails if any of them is out of date
//
// Three differences between the hosts are handled here:
// - Pages applies every matching rule in file order, and sends a header set by two rules
//   twice (two CSPs at once). The netlify.toml rules mean the specific one to apply there.
//   So the "/*" rule is written first, and a path rule that sets a header "/*" also sets
//   detaches it ("! Name", which Pages runs before that rule's own values), then sets its own.
// - Pages sends Access-Control-Allow-Origin: * on every file by default; Netlify sent it only
//   where netlify.toml says. The "/*" rule detaches it, so it is sent only on the public
//   files the path rules list, as before.
// - Pages serves /page.html at /page (it redirects), so a rule for an exact .html path is
//   written for both.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The [[headers]] blocks of a netlify.toml: [{ path, values: [[name, value]] }]. */
export function parseNetlifyHeaders(toml) {
  const rules = [];
  let rule = null;
  let inValues = false;
  for (const raw of toml.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line === '[[headers]]') { rule = { path: null, values: [] }; rules.push(rule); inValues = false; continue; }
    if (line === '[headers.values]') { inValues = true; continue; }
    if (line.startsWith('[')) { rule = null; inValues = false; continue; } // another table ([[redirects]] etc.)
    const m = line.match(/^([A-Za-z0-9-]+)\s*=\s*"((?:[^"\\]|\\.)*)"$/);
    if (!m || !rule) continue;
    if (!inValues && m[1] === 'for') rule.path = m[2];
    else if (inValues) rule.values.push([m[1], m[2].replace(/\\"/g, '"')]);
  }
  return rules.filter((r) => r.path && r.values.length);
}

/** The _headers text for those rules. */
export function headersFromNetlify(toml, { source = 'netlify.toml' } = {}) {
  const parsed = parseNetlifyHeaders(toml);
  // The site-wide rule first: Pages applies rules in file order.
  const rules = [...parsed.filter((r) => r.path === '/*'), ...parsed.filter((r) => r.path !== '/*')];
  const general = new Set((rules.find((r) => r.path === '/*')?.values || []).map(([k]) => k.toLowerCase()));
  const out = [`# Generated from ${source} by scripts/headers-file.mjs. Do not edit: change ${source} and regenerate.`, ''];
  for (const r of rules) {
    const paths = [r.path];
    if (/\.html$/.test(r.path)) paths.push(r.path.replace(/\.html$/, ''));
    for (const p of paths) {
      out.push(p);
      if (r.path === '/*') {
        if (!r.values.some(([k]) => k.toLowerCase() === 'access-control-allow-origin')) out.push('  ! Access-Control-Allow-Origin');
      } else for (const [k] of r.values) if (general.has(k.toLowerCase())) out.push(`  ! ${k}`);
      for (const [k, v] of r.values) out.push(`  ${k}: ${v}`);
      out.push('');
    }
  }
  return out.join('\n');
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SITES = ['patient-app', 'checker', 'agentlens/web'];

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const dir of SITES) {
    const toml = readFileSync(join(ROOT, dir, 'netlify.toml'), 'utf8');
    const text = headersFromNetlify(toml, { source: `${dir}/netlify.toml` });
    const file = join(ROOT, dir, '_headers');
    const now = existsSync(file) ? readFileSync(file, 'utf8') : '';
    if (check) { if (now !== text) { console.error(`out of date: ${dir}/_headers`); stale++; } }
    else { writeFileSync(file, text); console.log(`wrote ${dir}/_headers`); }
  }
  if (stale) process.exit(1);
}
