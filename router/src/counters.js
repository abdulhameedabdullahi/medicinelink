// Counters for the model route: per-visitor and per-day limits, and provider caps.
//
// Stored in D1 (binding COUNTERS) when it is bound, else in KV (RL_KV). D1 is the one to
// deploy with: the Workers Free plan allows 100,000 rows written a day in D1 but only
// 1,000 writes a day in KV, and one model call updates about four counters. D1 also adds
// in one statement, so parallel calls do not lose counts.
//
// Every counter has an expiry; expired rows are ignored and cleared from time to time.
// A counter store that fails must never stop a visitor getting an answer, so callers
// treat errors as "not counted" (see safeCounters).

const SCHEMA = 'CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)';
const schemaReady = new WeakMap(); // database → promise: the table is made once per isolate

function d1Counters(db, now) {
  const nowS = Math.floor(now / 1000);
  const ready = () => {
    if (!schemaReady.has(db)) schemaReady.set(db, db.prepare(SCHEMA).run().catch((e) => { schemaReady.delete(db); throw e; }));
    return schemaReady.get(db);
  };
  return {
    kind: 'd1',
    async get(key) {
      await ready();
      const row = await db.prepare('SELECT n FROM counters WHERE k = ?1 AND exp > ?2').bind(key, nowS).first();
      return Number(row?.n) || 0;
    },
    async add(key, amount, ttlSeconds) {
      await ready();
      const row = await db.prepare(
        `INSERT INTO counters (k, n, exp) VALUES (?1, ?2, ?3)
         ON CONFLICT(k) DO UPDATE SET
           n = CASE WHEN counters.exp <= ?4 THEN excluded.n ELSE counters.n + excluded.n END,
           exp = CASE WHEN counters.exp <= ?4 THEN excluded.exp ELSE counters.exp END
         RETURNING n`,
      ).bind(key, amount, nowS + ttlSeconds, nowS).first();
      // Clear expired rows now and then (about 1 call in 200).
      if (Math.random() < 0.005) await db.prepare('DELETE FROM counters WHERE exp <= ?1').bind(nowS).run();
      return Number(row?.n) || 0;
    },
  };
}

function kvCounters(kv) {
  const get = async (key) => {
    const n = Number(await kv.get(key));
    return Number.isFinite(n) ? n : 0;
  };
  return {
    kind: 'kv',
    get,
    async add(key, amount, ttlSeconds) {
      const next = (await get(key)) + amount;
      await kv.put(key, String(next), { expirationTtl: ttlSeconds });
      return next;
    },
  };
}

/** The counter store for this request. */
export function makeCounters(env, now = Date.now()) {
  return env?.COUNTERS?.prepare ? d1Counters(env.COUNTERS, now) : kvCounters(env.RL_KV);
}

/**
 * The same store, but an error reads as 0 and a failed add is skipped: the limits then
 * let the request through rather than refuse it or break the route.
 */
export function safeCounters(counters) {
  const quiet = (what) => (err) => { console.log(`counter ${what} failed: ${err?.message || err}`); return 0; };
  return {
    kind: counters.kind,
    get: (key) => counters.get(key).catch(quiet('read')),
    add: (key, amount, ttl) => counters.add(key, amount, ttl).catch(quiet('write')),
  };
}
