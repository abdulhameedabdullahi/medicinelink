// MedicineLink: a time limit on every model call made from this page.
// The runtime's deadline is only checked between steps, so one model request that never
// answers would otherwise hold a search or a chat reply for many minutes (seen once in a
// local test: 16 minutes). The limit leaves room for the router's own retries.
// Source: shared/brand/model-timeout.js (copied to every site by scripts/copy-brand.mjs).

export const MODEL_CALL_TIMEOUT_MS = 90_000;

export const isModelCall = (url, init = {}) =>
  /\/chat\/completions(?:$|\?)/.test(url) && String(init.method || 'GET').toUpperCase() === 'POST';

/** The caller's signal (if any) joined with a time limit. */
export function withTimeout(signal, ms) {
  const limit = AbortSignal.timeout(ms);
  if (!signal) return limit;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([signal, limit]);
  const c = new AbortController();
  const stop = (s) => () => c.abort(s.reason);
  signal.addEventListener('abort', stop(signal), { once: true });
  limit.addEventListener('abort', stop(limit), { once: true });
  return c.signal;
}

/**
 * Wrap target.fetch: each model call first awaits before(init) (e.g. a pacer), then runs
 * with a time limit. Other requests pass through unchanged.
 */
export function limitModelCalls(target = globalThis, { timeoutMs = MODEL_CALL_TIMEOUT_MS, before = null } = {}) {
  const original = target.fetch.bind(target);
  target.fetch = async (input, init = {}) => {
    const url = typeof input === 'string' ? input : input?.url || String(input);
    if (!isModelCall(url, init)) return original(input, init);
    if (before) await before(init);
    return original(input, { ...init, signal: withTimeout(init.signal, timeoutMs) });
  };
}
