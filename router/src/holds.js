// MedicineLink hold requests: "please hold this for me until …".
//
// A patient asks a pharmacy to hold one medicine; the pharmacist answers Yes or No.
// Stored in KV (binding RL_KV) and deleted after 24 hours. Kept out of index.js
// because a Worker's entry module may export only its handler.
//
// What a hold stores, and nothing more: pharmacy id, item, quantity, first name,
// pick-up time, an optional WhatsApp number, status and timestamps. No health details,
// no keys. Logs never contain any of these values.
//
// Routes (all JSON):
//   POST /api/holds                       create (from the pharmacy's own origin)
//   GET  /api/holds/:id                   status (patient app or that pharmacy)
//   GET  /api/pharmacies/:pid/holds       list, needs X-ML-Pin (that pharmacy's origin)
//   POST /api/holds/:id/decision          hold | decline, needs X-ML-Pin
//   /api/pharmacies/:pid/stock|listing    published stock and listing (src/published.js)

import { PHARMACIES } from './pharmacies.gen.js';
import { handlePublished } from './published.js';
import { hashIp } from './limits.js';
import { makeCounters, safeCounters } from './counters.js';

export const HOLD_TTL_SECONDS = 24 * 3600;
const MAX_BODY_BYTES = 2048;
const MAX_PENDING_PER_PHARMACY = 50;

export const HOLD_DEFAULTS = {
  HOLD_CREATES_PER_HOUR: 10, // per visitor IP
  PIN_FAILURES_PER_HOUR: 10, // per visitor IP, any pharmacy
  // Public stock and listing reads, per visitor IP. Reads come from each pharmacy's bridge,
  // which other teams' agents may call too; each bridge re-reads at most once a minute.
  // Over the limit the site falls back to its own stock.json, so a search still works.
  PUBLIC_READS_PER_HOUR: 600,
};

// Each pharmacy's own origins (pharmacies.gen.js, from the demo directory). Five demo
// pharmacies share one hosting site per place, each at its own base path, so an origin
// names a site, not one pharmacy: the PIN is what proves which pharmacy is asking.
export const PHARMACY_ORIGINS = Object.fromEntries(Object.entries(PHARMACIES).map(([id, p]) => [id, p.origins]));
// The patient app may only read a hold's status, by its unguessable id.
export const PATIENT_ORIGINS = ['https://medicinelink.netlify.app', 'http://localhost:8000', 'http://127.0.0.1:8000'];

const ID_RE = /^h_[A-Za-z0-9_-]{22}$/;
const PID_RE = /^[a-z0-9]+(?:-[a-z0-9]+){0,6}$/;
// Letters (any script), spaces, hyphen, apostrophe, full stop. No <, >, &, quotes, digits.
const NAME_RE = /^[\p{L}][\p{L}\p{M} .'’-]{0,39}$/u;
// A medicine as the stock file names it: letters, digits, spaces and . , % ( ) + / -
const ITEM_RE = /^[\p{L}\p{N}][\p{L}\p{N}\p{M} .,%()+\/'-]{0,119}$/u;

export function isHoldPath(pathname) {
  return /^\/api\/(holds|pharmacies)(\/|$)/.test(pathname);
}

/** Whether `origin` serves pharmacy `pid`'s own site. */
export function isPharmacyOrigin(origin, pid) {
  return !!PHARMACY_ORIGINS[pid]?.includes(origin);
}
function isAnyPharmacyOrigin(origin) {
  return Object.values(PHARMACY_ORIGINS).some((origins) => origins.includes(origin));
}
function knownOrigin(origin) {
  return PATIENT_ORIGINS.includes(origin) || isAnyPharmacyOrigin(origin);
}

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-ML-Pin',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

function json(origin, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(origin ? cors(origin) : {}) },
  });
}
const fail = (origin, status, code, message) => json(origin, status, { ok: false, error: code, message });

function num(env, name) {
  const v = Number(env?.[name]);
  return Number.isFinite(v) && String(env?.[name] ?? '').trim() !== '' ? v : HOLD_DEFAULTS[name];
}

export function newHoldId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return `h_${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
}
/** Constant-time PIN check: both sides are hashed to the same length first. */
async function pinMatches(given, expected) {
  if (!expected || typeof given !== 'string' || !given) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
export const pinSecretName = (pid) => PHARMACIES[pid]?.pin_secret || `PIN_${pid.toUpperCase().replace(/-/g, '_')}`;

async function kvJson(env, key) {
  const raw = await env.RL_KV.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
async function counter(env, key) {
  const n = Number(await env.RL_KV.get(key));
  return Number.isFinite(n) ? n : 0;
}
async function bump(env, key, ttl = 3600) {
  await env.RL_KV.put(key, String((await counter(env, key)) + 1), { expirationTtl: ttl });
}
const hourSlot = (now) => Math.floor(now / 3_600_000);

/** Validate a create body. Returns { value } or { error }. Rejects unknown fields. */
export function validateCreate(body, now = Date.now()) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Body must be a JSON object.' };
  const allowed = new Set(['pharmacy_id', 'item', 'quantity', 'first_name', 'pick_up_by', 'whatsapp']);
  for (const k of Object.keys(body)) if (!allowed.has(k)) return { error: `Unexpected field: ${k.slice(0, 40)}` };
  const { pharmacy_id, item, quantity, first_name, pick_up_by, whatsapp } = body;
  if (typeof pharmacy_id !== 'string' || !PID_RE.test(pharmacy_id) || !PHARMACY_ORIGINS[pharmacy_id]) return { error: 'Unknown pharmacy.' };
  if (typeof item !== 'string' || !ITEM_RE.test(item.trim())) return { error: 'Item must be 1–120 letters, digits or simple punctuation.' };
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) return { error: 'Quantity must be a whole number from 1 to 20.' };
  if (typeof first_name !== 'string' || !NAME_RE.test(first_name.trim())) return { error: 'First name must be 1–40 letters (no numbers or symbols).' };
  if (typeof pick_up_by !== 'string' || pick_up_by.length > 40) return { error: 'pick_up_by must be an ISO date-time.' };
  const by = Date.parse(pick_up_by);
  if (!Number.isFinite(by)) return { error: 'pick_up_by must be an ISO date-time.' };
  if (by < now - 5 * 60_000 || by > now + HOLD_TTL_SECONDS * 1000) return { error: 'Pick-up time must be within the next 24 hours.' };
  let wa;
  if (whatsapp !== undefined && whatsapp !== null && whatsapp !== '') {
    if (typeof whatsapp !== 'string' || whatsapp.length > 24) return { error: 'WhatsApp number is not valid.' };
    const digits = whatsapp.replace(/[\s()-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(digits)) return { error: 'WhatsApp number is not valid.' };
    wa = digits;
  }
  return {
    value: {
      pharmacy_id, item: item.trim(), quantity, first_name: first_name.trim(),
      pick_up_by: new Date(by).toISOString(), ...(wa ? { whatsapp: wa } : {}),
    },
  };
}

/** What anyone with the id may see: no name, no number. */
function publicView(h) {
  return {
    hold_id: h.id, status: h.status, pharmacy_id: h.pharmacy_id, item: h.item, quantity: h.quantity,
    pick_up_by: h.pick_up_by, ...(h.held_until ? { held_until: h.held_until } : {}),
    ...(h.decided_at ? { decided_at: h.decided_at } : {}), expires_at: h.expires_at,
  };
}
/** What the pharmacist sees on the Requests screen. */
function pharmacistView(h) {
  return { ...publicView(h), first_name: h.first_name, ...(h.whatsapp ? { whatsapp: h.whatsapp } : {}), created_at: h.created_at };
}

async function readJsonBody(request) {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) return { error: 'Send JSON.' };
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return { error: 'Request too large.', status: 413 };
  try { return { body: JSON.parse(raw) }; } catch { return { error: 'Body is not valid JSON.' }; }
}

async function loadHold(env, id, now) {
  if (!ID_RE.test(id)) return null;
  const h = await kvJson(env, `hold:${id}`);
  if (!h || Date.parse(h.expires_at) <= now) return null; // KV deletes it; never show it after 24 h
  return h;
}

async function pruneIndex(env, pid, now) {
  const idx = (await kvJson(env, `idx:${pid}`)) || [];
  return idx.filter((e) => e && ID_RE.test(e.id) && e.exp > now);
}

async function checkPin(env, request, pid, ip, now) {
  const failKey = `holdpin:${ip}:${hourSlot(now)}`;
  if ((await counter(env, failKey)) >= num(env, 'PIN_FAILURES_PER_HOUR')) return 'locked';
  if (!env?.[pinSecretName(pid)]) return 'unset';
  if (await pinMatches(request.headers.get('X-ML-Pin') || '', env[pinSecretName(pid)])) return 'ok';
  await bump(env, failKey);
  return 'bad';
}
const pinFailure = (origin, result) => (
  result === 'locked' ? fail(origin, 429, 'too_many_attempts', 'Too many wrong PINs. Try again in an hour.')
    : result === 'unset' ? fail(origin, 503, 'pharmacy_not_set_up', 'This pharmacy has no PIN set up yet.')
      : fail(origin, 401, 'wrong_pin', 'Wrong PIN.')
);

export async function handleHolds(request, env) {
  const origin = request.headers.get('Origin') || '';
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  const now = Date.now();
  // Only a salted, daily hash of the IP is stored (src/limits.js), never the address.
  const ip = await hashIp(request.headers.get('CF-Connecting-IP'), env, Math.floor(now / 86_400_000));

  if (!knownOrigin(origin)) return new Response('Forbidden origin', { status: 403 });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });

  // POST /api/holds — only from the pharmacy's own site (its action bridge window).
  if (path === '/api/holds' && request.method === 'POST') {
    if (!isAnyPharmacyOrigin(origin)) return fail(origin, 403, 'wrong_origin', 'Hold requests are sent from the pharmacy\'s own site.');
    const rateKey = `holdrate:${ip}:${hourSlot(now)}`;
    if ((await counter(env, rateKey)) >= num(env, 'HOLD_CREATES_PER_HOUR')) {
      return fail(origin, 429, 'rate_limited', 'Too many hold requests from this connection. Try again later.');
    }
    const { body, error, status } = await readJsonBody(request);
    if (error) return fail(origin, status || 400, 'invalid', error);
    const { value, error: invalid } = validateCreate(body, now);
    if (invalid) return fail(origin, 400, 'invalid', invalid);
    if (!isPharmacyOrigin(origin, value.pharmacy_id)) return fail(origin, 403, 'wrong_origin', 'A pharmacy can only receive holds for itself.');
    const from = value.pharmacy_id;
    const idx = await pruneIndex(env, from, now);
    if (idx.length >= MAX_PENDING_PER_PHARMACY) return fail(origin, 503, 'pharmacy_busy', 'This pharmacy has too many open requests. Please call them.');
    await bump(env, rateKey);
    const id = newHoldId();
    const hold = {
      id, ...value, status: 'pending',
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + HOLD_TTL_SECONDS * 1000).toISOString(),
    };
    await env.RL_KV.put(`hold:${id}`, JSON.stringify(hold), { expirationTtl: HOLD_TTL_SECONDS });
    idx.push({ id, exp: now + HOLD_TTL_SECONDS * 1000 });
    await env.RL_KV.put(`idx:${from}`, JSON.stringify(idx), { expirationTtl: HOLD_TTL_SECONDS });
    console.log('hold created'); // no ids, names or numbers in logs
    return json(origin, 201, { ok: true, ...publicView(hold) });
  }

  // GET /api/holds/:id — the unguessable id is the capability. No name or number in it.
  let m = path.match(/^\/api\/holds\/([^/]+)$/);
  if (m && request.method === 'GET') {
    const hold = await loadHold(env, m[1], now);
    if (!hold) return fail(origin, 404, 'not_found', 'No such request, or it has expired.');
    if (!PATIENT_ORIGINS.includes(origin) && !isPharmacyOrigin(origin, hold.pharmacy_id)) return fail(origin, 404, 'not_found', 'No such request, or it has expired.');
    return json(origin, 200, { ok: true, ...publicView(hold) });
  }

  // GET /api/pharmacies/:pid/holds — the pharmacist's list.
  m = path.match(/^\/api\/pharmacies\/([^/]+)\/holds$/);
  if (m && request.method === 'GET') {
    const pid = m[1];
    if (!PID_RE.test(pid) || !PHARMACY_ORIGINS[pid]) return fail(origin, 404, 'not_found', 'Unknown pharmacy.');
    if (!isPharmacyOrigin(origin, pid)) return fail(origin, 403, 'wrong_origin', 'Open this list on the pharmacy\'s own site.');
    const pin = await checkPin(env, request, pid, ip, now);
    if (pin !== 'ok') return pinFailure(origin, pin);
    const idx = await pruneIndex(env, pid, now);
    const holds = (await Promise.all(idx.map((e) => loadHold(env, e.id, now)))).filter(Boolean);
    // Pending first, then newest first.
    holds.sort((a, b) => (b.status === 'pending') - (a.status === 'pending') || b.created_at.localeCompare(a.created_at));
    return json(origin, 200, { ok: true, pharmacy_id: pid, holds: holds.map(pharmacistView) });
  }

  // POST /api/holds/:id/decision — Yes, hold it / No.
  m = path.match(/^\/api\/holds\/([^/]+)\/decision$/);
  if (m && request.method === 'POST') {
    const hold = await loadHold(env, m[1], now);
    if (!hold) return fail(origin, 404, 'not_found', 'No such request, or it has expired.');
    if (!isPharmacyOrigin(origin, hold.pharmacy_id)) return fail(origin, 403, 'wrong_origin', 'Answer on the pharmacy\'s own site.');
    const pin = await checkPin(env, request, hold.pharmacy_id, ip, now);
    if (pin !== 'ok') return pinFailure(origin, pin);
    const { body, error, status } = await readJsonBody(request);
    if (error) return fail(origin, status || 400, 'invalid', error);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(origin, 400, 'invalid', 'Body must be a JSON object.');
    for (const k of Object.keys(body)) if (!['decision', 'held_until'].includes(k)) return fail(origin, 400, 'invalid', 'Unexpected field.');
    if (!['hold', 'decline'].includes(body.decision)) return fail(origin, 400, 'invalid', 'decision must be "hold" or "decline".');
    if (hold.status !== 'pending') return fail(origin, 409, 'already_answered', `Already answered: ${hold.status}.`);
    if (body.decision === 'hold') {
      let until = Date.parse(hold.pick_up_by);
      if (body.held_until !== undefined && body.held_until !== null && body.held_until !== '') {
        until = typeof body.held_until === 'string' && body.held_until.length <= 40 ? Date.parse(body.held_until) : NaN;
        if (!Number.isFinite(until)) return fail(origin, 400, 'invalid', 'held_until must be an ISO date-time.');
      }
      if (until <= now || until > Date.parse(hold.expires_at)) return fail(origin, 400, 'invalid', 'Held-until time must be later today, within 24 hours of the request.');
      hold.status = 'held';
      hold.held_until = new Date(until).toISOString();
    } else {
      hold.status = 'declined';
    }
    hold.decided_at = new Date(now).toISOString();
    const ttl = Math.max(60, Math.ceil((Date.parse(hold.expires_at) - now) / 1000));
    await env.RL_KV.put(`hold:${hold.id}`, JSON.stringify(hold), { expirationTtl: ttl });
    console.log(`hold ${hold.status}`);
    return json(origin, 200, { ok: true, ...publicView(hold) });
  }

  // /api/pharmacies/:pid/stock and /listing — what the pharmacist publishes.
  if (request.method === 'GET' && /^\/api\/pharmacies\/[^/]+\/(stock|listing)$/.test(path)) {
    const counters = safeCounters(makeCounters(env, now));
    const readKey = `readrate:${ip}:${hourSlot(now)}`;
    if ((await counters.get(readKey)) >= num(env, 'PUBLIC_READS_PER_HOUR')) {
      return fail(origin, 429, 'rate_limited', 'Too many reads from this connection. Try again later.');
    }
    await counters.add(readKey, 1, 3600);
  }
  const published = await handlePublished(request, env, {
    origin, path, now, ip, json, fail, checkPin, pinFailure, isPharmacyOrigin,
    knownPharmacy: (pid) => PID_RE.test(pid) && !!PHARMACY_ORIGINS[pid],
  });
  if (published) return published;

  return fail(origin, 404, 'not_found', 'Not found.');
}
