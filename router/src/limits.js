// Daily limits that keep the free model allowance from running dry.
//
// 1. Per visitor: at most IP_DAILY_REQUESTS model requests a day from one IP address.
// 2. Reserve: the last GLOBAL_RESERVE_FRACTION of the day's combined free allowance is
//    kept for visitors who are new today. Once the day's total passes the soft limit,
//    a visitor is served only if every request they made today came after that point,
//    and only up to RESERVE_VISITOR_REQUESTS (about one search). So a fresh visitor, such
//    as a judge or the official checker, still gets an answer after heavy use.
//
// IP addresses are never stored or logged: each is hashed (SHA-256, with the optional
// IP_HASH_SALT secret and the day), and every counter here expires after 24 hours.
// Counters live in D1 or KV (src/counters.js); if the store fails, the request is served.

export const LIMIT_DEFAULTS = {
  IP_DAILY_REQUESTS: 120, // one search is about 12-20 model calls: room for 6-10 searches
  GLOBAL_RESERVE_FRACTION: 0.15,
  RESERVE_VISITOR_REQUESTS: 20, // enough for one search, or the checker's one request
};

export const DAY_TTL = 86_400;

export const LIMIT_MESSAGES = {
  'ip-daily': 'You have used MedicineLink a lot today. Please try again tomorrow.',
  reserve: 'MedicineLink has had a very busy day. Please try again tomorrow.',
};

function num(env, name, fallback) {
  const v = Number(env?.[name]);
  return Number.isFinite(v) && String(env?.[name] ?? '').trim() !== '' ? v : fallback;
}

/** A short, one-way name for an IP address, different each day. */
export async function hashIp(ip, env, day) {
  const data = new TextEncoder().encode(`${env?.IP_HASH_SALT || ''}|${day}|${ip || 'unknown'}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The day's combined free allowance: the daily request caps of the free providers this
 * deployment can use (secret or binding set). GLOBAL_DAILY_REQUESTS overrides it.
 */
export function freeAllowance(env, providers) {
  const set = num(env, 'GLOBAL_DAILY_REQUESTS', NaN);
  if (Number.isFinite(set)) return set;
  return providers
    .filter((p) => !p.needsCredit && (p.kind === 'workers-ai' ? !!env?.[p.binding]?.run : !!env?.[p.secret]))
    .reduce((n, p) => n + (Number(p.dailyRequests) || 0), 0);
}

/**
 * Whether this visitor may make a model request now. Returns { ok: true, reserve } or
 * { ok: false, reason } with reason 'ip-daily' or 'reserve'.
 */
export async function checkDailyLimits(env, counters, { ipHash, day, allowance }) {
  const ipUsed = await counters.get(`ipday:${ipHash}:${day}`);
  if (ipUsed >= num(env, 'IP_DAILY_REQUESTS', LIMIT_DEFAULTS.IP_DAILY_REQUESTS)) return { ok: false, reason: 'ip-daily' };
  const fraction = Math.min(1, Math.max(0, num(env, 'GLOBAL_RESERVE_FRACTION', LIMIT_DEFAULTS.GLOBAL_RESERVE_FRACTION)));
  const soft = Math.floor(allowance * (1 - fraction));
  const total = await counters.get(`globalday:${day}`);
  if (allowance <= 0 || total < soft) return { ok: true, reserve: false };
  // Past the soft limit: only visitors whose requests today all came from the reserve.
  const inReserve = await counters.get(`ipreserve:${ipHash}:${day}`);
  const fresh = ipUsed === inReserve;
  if (!fresh || inReserve >= num(env, 'RESERVE_VISITOR_REQUESTS', LIMIT_DEFAULTS.RESERVE_VISITOR_REQUESTS)) {
    return { ok: false, reason: 'reserve' };
  }
  return { ok: true, reserve: true };
}

/** Count one model request for this visitor and for the day. */
export async function recordRequest(counters, { ipHash, day, reserve }) {
  const bump = (key) => counters.add(key, 1, DAY_TTL);
  await Promise.all([
    bump(`ipday:${ipHash}:${day}`),
    bump(`globalday:${day}`),
    reserve ? bump(`ipreserve:${ipHash}:${day}`) : null,
  ]);
}
