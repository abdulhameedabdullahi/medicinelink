/**
 * dev-server.mjs — multi-origin local dev server for MedicineLink
 *
 * Serves each site on its own port so they have distinct origins, matching
 * what Netlify will provide in production. CORS and CSP headers mirror
 * the per-site netlify.toml rules.
 *
 * Usage:  node dev-server.mjs
 *   or:   npm run dev:all
 *
 * Ports:
 *   8000  patient-app
 *   8001  pharmacy-1
 *   8002  pharmacy-2
 *   8003  pharmacy-3
 *   8004  checker
 *   8005  agentlens/web
 *   8006  pharmacy-kit (landing page)
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SITES = [
  { port: 8000, dir: 'patient-app',                                name: 'patient-app' },
  { port: 8001, dir: 'pharmacy-kit/sites/pharmacy-1/dist',         name: 'pharmacy-1'  },
  { port: 8002, dir: 'pharmacy-kit/sites/pharmacy-2/dist',         name: 'pharmacy-2'  },
  { port: 8003, dir: 'pharmacy-kit/sites/pharmacy-3/dist',         name: 'pharmacy-3'  },
  { port: 8004, dir: 'checker',                                     name: 'checker'     },
  { port: 8005, dir: 'agentlens/web',                              name: 'agentlens'   },
  { port: 8006, dir: 'pharmacy-kit',                               name: 'pharmacy-kit' },
];

// Pharmacy origins that the patient-app is allowed to load.
const PHARMACY_ORIGINS = [
  'http://localhost:8001',
  'http://localhost:8002',
  'http://localhost:8003',
];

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

function isCorsPath(urlPath) {
  return (
    urlPath === '/agent-manifest.json' ||
    urlPath === '/pharmacy.network.json' ||
    urlPath === '/medicinelink.network.json' ||
    urlPath === '/nafdac_checker.network.json' ||
    urlPath === '/stock.json' ||
    urlPath === '/profile.json' ||
    urlPath === '/links.json' ||
    isBridgePath(urlPath)
  );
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
const LIVE_TO_LOCAL = [
  ['https://medicinelink.netlify.app', 'http://localhost:8000'],
  ['https://ml-pharmacy-1.netlify.app', 'http://localhost:8001'],
  ['https://ml-pharmacy-2.netlify.app', 'http://localhost:8002'],
  ['https://ml-pharmacy-3.netlify.app', 'http://localhost:8003'],
  ['https://ml-checker.netlify.app', 'http://localhost:8004'],
  // Opt-in: ROUTER_LOCAL=http://localhost:8787 points the sites at `wrangler dev`.
  ...(process.env.ROUTER_LOCAL ? [['https://ml-router.medicinelink.workers.dev', process.env.ROUTER_LOCAL]] : []),
];

function localiseJson(buf) {
  let text = buf.toString('utf8');
  for (const [live, local] of LIVE_TO_LOCAL) text = text.split(live).join(local);
  return Buffer.from(text, 'utf8');
}

// CSP allows LLM providers + all local ports for cross-origin iframes.
const LOCAL_ORIGINS = SITES.map(s => `http://localhost:${s.port}`).join(' ');
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  // Mirrors production netlify.toml: the sites' publisher-funded router must be reachable,
  // or every agent page fails before it sends a model request (conformance P1).
  // `https:` lets judges.html reach the custom OpenAI-compatible base URL a judge types;
  // patient-app/netlify.toml allows the same. The key still goes only to that URL.
  `connect-src 'self' https: ${LOCAL_ORIGINS}${process.env.ROUTER_LOCAL ? ` ${new URL(process.env.ROUTER_LOCAL).origin}` : ''}`,
  `frame-src 'self' ${LOCAL_ORIGINS}`,
].join('; ');

function baseHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy':        'strict-origin-when-cross-origin',
    'Content-Security-Policy': CSP,
  };
}

function createServer(siteDir, port, name) {
  const root = path.resolve(__dirname, siteDir);

  const server = http.createServer((req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { ...baseHeaders(), ...corsHeaders() });
      res.end();
      return;
    }

    let urlPath = new URL(req.url, `http://localhost:${port}`).pathname;
    // Directory → index.html
    if (urlPath.endsWith('/')) urlPath += 'index.html';

    const filePath = path.join(root, urlPath);

    // Prevent path traversal outside root
    if (!filePath.startsWith(root + path.sep) && filePath !== root) {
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
        if (err.code === 'ENOENT' && path.extname(urlPath)) {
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
      res.end(ext === '.json' ? localiseJson(data) : data);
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

console.log('\nMedicineLink dev servers starting…\n');
SITES.forEach(({ port, dir, name }) => createServer(dir, port, name));
console.log('\nAll sites ready. Press Ctrl+C to stop.\n');
