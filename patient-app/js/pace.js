// Spaces out this page's model calls so one search stays under free tiers' per-minute
// token limits (Groq's free tier: 8,000 tokens a minute per model).
//
// Every agent of a search runs in this page: the coordinator, and each pharmacy's and the
// checker's network once the visitor allows it. Their model calls all pass through
// fetch, so one pacer here covers them all. Each call waits for:
//   - a gap since the previous call started (the three pharmacies answer in parallel,
//     so their first calls would otherwise all start at once), and
//   - room in a one-minute token budget (estimated from the request's size).
// No call waits longer than maxWaitMs, so a search still fits the runtime's 90 seconds.
//
// Each model call also gets a time limit (callTimeoutMs; see brand/model-timeout.js).

import { limitModelCalls, MODEL_CALL_TIMEOUT_MS } from '../brand/model-timeout.js';

export const PACE = { gapMs: 1500, tokensPerMinute: 14000, maxWaitMs: 8000, callTimeoutMs: MODEL_CALL_TIMEOUT_MS };

const estimateTokens = (body) => Math.ceil(String(body || '').length / 4) + 300; // + a short answer

/** A pacer: await acquire(tokens) before each call. now/sleep are injectable for tests. */
export function createPacer({ gapMs = PACE.gapMs, tokensPerMinute = PACE.tokensPerMinute, maxWaitMs = PACE.maxWaitMs, now = () => Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const window = []; // { at, tokens } of calls started in the last minute
  let lastStart = -Infinity;
  let queue = Promise.resolve();

  const waitFor = (tokens, t) => {
    while (window.length && window[0].at <= t - 60_000) window.shift();
    let wait = Math.max(0, lastStart + gapMs - t);
    let used = window.reduce((n, w) => n + w.tokens, 0);
    for (const w of window) {
      if (used + tokens <= tokensPerMinute) break;
      used -= w.tokens;
      wait = Math.max(wait, w.at + 60_000 - t);
    }
    return Math.min(wait, maxWaitMs);
  };

  return {
    acquire(tokens) {
      const turn = queue.then(async () => {
        const wait = waitFor(tokens, now());
        if (wait > 0) await sleep(wait);
        const at = now();
        lastStart = at;
        window.push({ at, tokens });
        return wait;
      });
      queue = turn.catch(() => {});
      return turn;
    },
  };
}

/** Wrap fetch so every chat-completions POST waits its turn and has a time limit. Returns the pacer. */
export function paceModelCalls(target = globalThis, options = {}) {
  const pacer = createPacer(options);
  limitModelCalls(target, {
    timeoutMs: options.callTimeoutMs ?? PACE.callTimeoutMs,
    before: (init) => pacer.acquire(estimateTokens(init.body)),
  });
  return pacer;
}
