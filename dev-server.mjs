/**
 * dev-server.mjs — multi-origin local dev server for MedicineLink
 *
 * Serves each site on its own port so they have distinct origins, matching
 * what the static host (Cloudflare Pages) provides in production. CORS and CSP headers mirror
 * the per-site netlify.toml rules.
 *
 * Usage:  node dev-server.mjs
 *   or:   npm run dev:all
 *
 * Ports:
 *   8000  patient-app
 *   8011  pharmacies-abuja   (5 demo pharmacies, each at /<slug>/)
 *   8012  pharmacies-kano
 *   8013  pharmacies-kaduna
 *   8014  pharmacies-lagos
 *   8004  checker
 *   8005  agentlens/web
 *   8006  pharmacy-kit (landing page)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// The four pharmacy hosting sites, from the demo directory (pharmacy-kit/places).
const PLACES = JSON.parse(fs.readFileSync(path.join(__dirname, 'pharmacy-kit', 'places', 'places.json'), 'utf8')).places;
const HOSTS = PLACES.map((p) => ({ port: Number(new URL(p.local).port), dir: `pharmacy-kit/hosts/${p.id}`, name: `pharmacies-${p.id}`, live: p.host, shared: true }));

const SITES = [
  { port: 8000, dir: 'patient-app',                                name: 'patient-app' },
  ...HOSTS,
  { port: 8004, dir: 'checker',                                     name: 'checker'     },
  { port: 8005, dir: 'agentlens/web',                              name: 'agentlens'   },
  { port: 8006, dir: 'pharmacy-kit',                               name: 'pharmacy-kit' },
];

// A host's pharmacies share its runtime/, brand/ and data/ (Netlify: _redirects, 200).
const SHARED_RE = /^\/[^/]+\/(runtime|brand|data)\/(.*)$/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.mjs':  'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.csv':  'text/csv; charset=utf-8',
  '.txt':  'text/plain; charset=utf-8',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
};

function isBridgePath(urlPath) {
  return urlPath.startsWith('/bridge/');
}

// The same files, at the site root or at a pharmacy's base path (/<slug>/…).
const CORS_FILES = new Set(['agent-manifest.json', 'pharmacy.network.json', 'medicinelink.network.json', 'nafdac_checker.network.json', 'stock.json', 'profile.json', 'links.json', 'config.json']);
function isCorsPath(urlPath) {
  const parts = urlPath.split('/').filter(Boolean);
  return (parts.length <= 2 && CORS_FILES.has(parts[parts.length - 1])) || isBridgePath(urlPath) || /^\/[^/]+\/bridge\//.test(urlPath);
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

// The committed JSON (links.json, allowed_peers) names the live https origins, so a
// deploy is always correct. Locally, each live origin is served as its local port.
const WORKER_PORT = Number(process.env.WORKER_PORT || 8787);
const WORKER_LOCAL = `http://localhost:${WORKER_PORT}`;
const MODEL_LOCAL = (process.env.ROUTER_LOCAL || WORKER_LOCAL).replace(/\/$/, '');
// TRUST_PARTNER_LOCAL=http://localhost:8798: tests serve a stand-in for Agent Customs there
// (tests/fixtures/fake-customs), because the real one refuses to inspect local addresses.
const TRUST_LOCAL = process.env.TRUST_PARTNER_LOCAL || '';
const LIVE_TO_LOCAL = [
  ...(TRUST_LOCAL ? [['https://montbaga.github.io', TRUST_LOCAL]] : []),
  ['https://medicinelink.pages.dev', 'http://localhost:8000'],
  ...HOSTS.map((h) => [h.live, `http://localhost:${h.port}`]),
  ['https://ml-checker.pages.dev', 'http://localhost:8004'],
  // Model calls go to the in-process worker, or to ROUTER_LOCAL when set.
  ['https://ml-router.medicinelink.workers.dev/api/v1', `${MODEL_LOCAL}/api/v1`],
  // Everything else on the worker (the hold API) is the in-process worker.
  ['https://ml-router.medicinelink.workers.dev', WORKER_LOCAL],
];

// SAME_ORIGIN_MODEL=1: each site serves the model route at its own address (/api/v1),
// proxied to the worker or ROUTER_LOCAL. The Stage 1 check with --local-site lets a page
// reach only its own address, the way a live site reaches its public router.
const SAME_ORIGIN_MODEL = process.env.SAME_ORIGIN_MODEL === '1';

function localiseJson(buf, port) {
  let text = buf.toString('utf8');
  if (SAME_ORIGIN_MODEL && port) text = text.split('https://ml-router.medicinelink.workers.dev/api/v1').join(`http://localhost:${port}/api/v1`);
  for (const [live, local] of LIVE_TO_LOCAL) text = text.split(live).join(local);
  return Buffer.from(text, 'utf8');
}

// CSP allows LLM providers + all local ports for cross-origin iframes.
const LOCAL_ORIGINS = [...SITES.map(s => `http://localhost:${s.port}`), WORKER_LOCAL].join(' ');
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  // Mirrors production netlify.toml: the sites' publisher-funded router must be reachable,
  // or every agent page fails before it sends a model request (conformance P1).
  // `https:` lets judges.html reach the custom OpenAI-compatible base URL a judge types;
  // patient-app/netlify.toml allows the same. The key still goes only to that URL.
  `connect-src 'self' https: ${LOCAL_ORIGINS} ${new URL(MODEL_LOCAL).origin}`,
  // Agent Customs' action bridge (the trust check), or its local stand-in in tests.
  `frame-src 'self' ${LOCAL_ORIGINS} ${TRUST_LOCAL || 'https://montbaga.github.io'}`,
].join('; ');

function baseHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy':        'strict-origin-when-cross-origin',
    'Content-Security-Policy': CSP,
  };
}

/** Forward a same-origin model request to the router (streams the answer back). */
function proxyModel(req, res) {
  const target = new URL(req.url, MODEL_LOCAL);
  const headers = { 'content-type': req.headers['content-type'] || 'application/json' };
  if (req.headers.origin) headers.origin = req.headers.origin;
  const up = http.request(target, { method: req.method, headers }, (r) => {
    const h = { ...r.headers };
    delete h['access-control-allow-origin'];
    res.writeHead(r.statusCode || 502, h);
    r.pipe(res);
  });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(up);
}

/** A site's _redirects lines with a 301/302 status (Netlify format): Map path → { to, status }. */
function readRedirects(root) {
  const out = new Map();
  const file = path.join(root, '_redirects');
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.trim().startsWith('#')) continue; // comments are whole lines
    const [from, to, status] = line.trim().split(/\s+/);
    if (from?.startsWith('/') && to && (status === '301' || status === '302')) out.set(from, { to, status: Number(status) });
  }
  return out;
}

const localiseUrl = (url) => LIVE_TO_LOCAL.reduce((u, [live, local]) => u.split(live).join(local), url);

function createServer(siteDir, port, name, { shared = false, pharmacyOverrides = {} } = {}) {
  const root = path.resolve(__dirname, siteDir);
  const redirects = readRedirects(root);

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...baseHeaders(), ...corsHeaders() });
      res.end();
      return;
    }

    let urlPath = new URL(req.url, `http://localhost:${port}`).pathname;
    if (SAME_ORIGIN_MODEL && urlPath.startsWith('/api/v1/')) { proxyModel(req, res); return; }
    // 301/302 lines of the site's _redirects, as Netlify serves them (live origins → local ports).
    const redirect = redirects.get(urlPath);
    if (redirect) { res.writeHead(redirect.status, { ...baseHeaders(), Location: localiseUrl(redirect.to) }); res.end(); return; }
    // Directory → index.html
    if (urlPath.endsWith('/')) urlPath += 'index.html';

    // A pharmacy served from another folder (the browser tests' malicious fixture).
    let base = root;
    const fullPath = urlPath;
    const slug = urlPath.split('/')[1];
    if (pharmacyOverrides[slug]) { base = path.resolve(pharmacyOverrides[slug]); urlPath = urlPath.slice(slug.length + 1) || '/index.html'; }
    let filePath = path.join(base, urlPath);
    // /<slug>/runtime/… → /runtime/… (the host's shared copy), as _redirects does on Netlify.
    const m = shared && fullPath.match(SHARED_RE);
    if (m && !fs.existsSync(filePath)) filePath = path.join(root, m[1], m[2]);

    // Prevent path traversal outside root
    if ((!filePath.startsWith(root + path.sep) && filePath !== root) && (!filePath.startsWith(base + path.sep))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || 'application/octet-stream';

    const headers = { ...baseHeaders(), 'Content-Type': contentType };

    // CORS on manifest/network/stock/profile/bridge paths
    if (isCorsPath(urlPath)) {
      Object.assign(headers, corsHeaders());
    }

    // Bridge pages must NOT have X-Frame-Options: DENY.
    // We never set X-Frame-Options in dev (it defaults to absent),
    // but log a note so the check is visible.

    fs.readFile(filePath, (err, data) => {
      if (err) {
        if (err.code === 'ENOENT' && shared && fs.existsSync(path.join(root, '404.html')) && !path.extname(urlPath).match(/\.(json|js|css)$/)) {
          res.writeHead(404, { ...baseHeaders(), 'Content-Type': 'text/html; charset=utf-8' });
          res.end(fs.readFileSync(path.join(root, '404.html')));
        } else if (err.code === 'ENOENT' && path.extname(urlPath)) {
          // A missing file (e.g. /links.json) is a 404, as on Netlify, which has no
          // SPA redirect. Answering with index.html made agents read HTML as JSON.
          res.writeHead(404, { ...baseHeaders(), 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
        } else if (err.code === 'ENOENT') {
          // SPA fallback: return index.html for unknown extensionless paths
          fs.readFile(path.join(root, 'index.html'), (err2, data2) => {
            if (err2) { res.writeHead(404); res.end('Not found'); return; }
            res.writeHead(200, { ...headers, 'Content-Type': 'text/html; charset=utf-8' });
            res.end(data2);
          });
        } else {
          res.writeHead(500);
          res.end('Server error');
        }
        return;
      }
      res.writeHead(200, headers);
      res.end(ext === '.json' ? localiseJson(data, port) : data);
    });
  });

  server.listen(port, () => {
    console.log(`  ${name.padEnd(14)} → http://localhost:${port}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`  ERROR: port ${port} already in use (${name}). Kill the process using it and retry.`);
    } else {
      console.error(`  ERROR ${name}:`, err.message);
    }
  });

  return server;
}

// ── The worker, in-process ───────────────────────────────────────────────────
// The same code Cloudflare runs (router/src/index.js), with an in-memory KV that
// honours expirationTtl. Restarting the dev server clears all holds.

// Demo PINs of the 20 sample pharmacies (their profile.json demo_pin), as the README
// documents for judges. router/.dev.vars may set others; production uses worker secrets.
export const DEMO_PINS = Object.fromEntries(PLACES.flatMap((place) => place.pharmacies.map((p) => {
  const profile = JSON.parse(fs.readFileSync(path.join(__dirname, 'pharmacy-kit', 'places', place.id, p.id, 'profile.json'), 'utf8'));
  return [`PIN_${p.id.toUpperCase().replace(/-/g, '_')}`, profile.demo_pin];
})));

function readDevVars() {
  const file = path.join(__dirname, 'router', '.dev.vars');
  const vars = {};
  if (!fs.existsSync(file)) return vars;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m && !line.trim().startsWith('#')) vars[m[1]] = m[2];
  }
  return vars;
}

export function memoryKv() {
  const store = new Map();
  return {
    async get(k) { const e = store.get(k); if (!e) return null; if (e.exp && e.exp <= Date.now()) { store.delete(k); return null; } return e.v; },
    async put(k, v, opts = {}) { store.set(k, { v: String(v), exp: opts.expirationTtl ? Date.now() + opts.expirationTtl * 1000 : null }); },
    async delete(k) { store.delete(k); },
  };
}

/**
 * The real Workers AI binding for local runs, through wrangler's platform proxy and the
 * developer's own `wrangler login` (no key). Only with WORKERS_AI=1, so ordinary local
 * runs and tests never call Cloudflare. Null when wrangler is missing or not logged in.
 */
export async function workersAiBinding() {
  if (process.env.WORKERS_AI !== '1') return null;
  try {
    const routerDir = path.join(__dirname, 'router');
    const wrangler = createRequire(path.join(routerDir, 'package.json'))('wrangler');
    const proxy = await wrangler.getPlatformProxy({ configPath: path.join(routerDir, 'wrangler.toml'), persist: false });
    const ai = proxy.env.AI;
    try {
      await ai.run('@cf/zai-org/glm-4.7-flash', { messages: [{ role: 'user', content: 'ok' }], max_completion_tokens: 1 });
    } catch (err) {
      if (/not logged in|authenticat/i.test(String(err?.message))) {
        console.log('  Workers AI: not logged in. Run: cd router && npx wrangler login');
        await proxy.dispose();
        return null;
      }
    }
    return { ai, dispose: () => proxy.dispose() };
  } catch (err) {
    console.log(`  Workers AI: unavailable locally (${String(err?.message || err).slice(0, 120)})`);
    return null;
  }
}

export async function startWorker(port = WORKER_PORT, extraEnv = {}) {
  const { default: worker } = await import('./router/src/index.js');
  const devVars = readDevVars();
  const wai = await workersAiBinding();
  // Local testing makes many requests from one address; production keeps the strict limit.
  const env = { HOLD_CREATES_PER_HOUR: '500', IP_DAILY_REQUESTS: '100000', GLOBAL_RESERVE_FRACTION: '0', /* local: every request shares one IP; .dev.vars may override */ ...DEMO_PINS, ...devVars, ...extraEnv, RL_KV: memoryKv(), ...(wai ? { AI: wai.ai } : {}) };
  const providers = [...['OPENROUTER_API_KEY', 'GROQ_API_KEY'].filter(k => env[k]), ...(wai ? ['Workers AI'] : [])];
  const server = http.createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      headers.set('CF-Connecting-IP', req.socket.remoteAddress || 'local');
      const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks);
      const request = new Request(`http://localhost:${port}${req.url}`, { method: req.method, headers, body });
      const response = await worker.fetch(request, env, { waitUntil: (p) => p });
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) for await (const chunk of response.body) res.write(chunk);
      res.end();
    } catch (err) {
      console.error('  worker error:', err.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(port, resolve));
  server.on('close', () => wai?.dispose());
  return { server, env, providers };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  console.log('\nMedicineLink dev servers starting…\n');
  // SITE_OVERRIDES='{"pharmacies-kano/unity-pharmacy":"<dir>"}' serves another folder for
  // one pharmacy (the browser tests use it for the malicious fixture pharmacy), or
  // '{"<site name>":"<dir>"}' for a whole site.
  const overrides = process.env.SITE_OVERRIDES ? JSON.parse(process.env.SITE_OVERRIDES) : {};
  SITES.forEach(({ port, dir, name, shared }) => {
    const pharmacyOverrides = Object.fromEntries(Object.entries(overrides).filter(([k]) => k.startsWith(`${name}/`)).map(([k, v]) => [k.slice(name.length + 1), v]));
    createServer(overrides[name] || dir, port, name, { shared, pharmacyOverrides });
  });
  const { providers } = await startWorker();
  console.log(`  ${'worker'.padEnd(14)} → ${WORKER_LOCAL}  (holds + model route; providers with a key in router/.dev.vars: ${providers.join(', ') || 'none'})`);
  if (process.env.ROUTER_LOCAL) console.log(`  model calls    → ${MODEL_LOCAL} (ROUTER_LOCAL)`);
  else if (!providers.length) console.log('  NOTE: no provider key in router/.dev.vars, so searches get the "very busy" reply. See README → Run locally.');
  console.log('\nAll sites ready. Press Ctrl+C to stop.\n');
}

export { createServer, SITES };
