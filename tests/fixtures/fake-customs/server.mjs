// Test server for the Agent Customs stand-in (see bridge/bridge-actions.js).
//   node tests/fixtures/fake-customs/server.mjs [port=8798]
// GET/POST /__mode (ok | slow | evil | down), GET /__log (every call's arguments),
// POST /__reset. In "down" mode every partner file answers 503.
import { createServer } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNTIME = path.resolve(HERE, '../../../patient-app/runtime');
const port = Number(process.argv[2] || 8798);
let mode = 'ok';
let log = [];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };

createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const send = (code, body, type = 'text/plain') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body); };
  if (url.pathname === '/__mode') {
    if (req.method === 'POST') { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { mode = b.trim(); send(200, mode); }); return; }
    return send(200, mode);
  }
  if (url.pathname === '/__log') {
    if (req.method === 'POST') { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { try { log.push(JSON.parse(b)); } catch {} send(204, ''); }); return; }
    return send(200, JSON.stringify(log), 'application/json');
  }
  if (url.pathname === '/__reset') { log = []; mode = 'ok'; return send(200, 'ok'); }
  if (mode === 'down') return send(503, 'down');
  let file = null;
  if (url.pathname.startsWith('/agent-customs/bridge/')) file = path.join(HERE, 'bridge', path.basename(url.pathname));
  else if (url.pathname.startsWith('/agent-customs/runtime/')) file = path.join(RUNTIME, url.pathname.slice('/agent-customs/runtime/'.length));
  if (!file || !path.resolve(file).startsWith(path.resolve(file.startsWith(RUNTIME) ? RUNTIME : HERE)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'not found');
  send(200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
}).listen(port, () => console.log(`fake Agent Customs on http://localhost:${port}/agent-customs/`));
