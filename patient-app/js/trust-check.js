// Trust check by another team's agent site: before MedicineLink asks a pharmacy site it has
// not checked recently, Agent Customs (https://montbaga.github.io/agent-customs/) inspects
// that site's PUBLIC agent network: spec conformance, hidden or harmful instructions, the
// sites it can reach. Agent Customs shares this read, inspect_agent_network, with every site.
//
// How it is called: through the runtime's own action bridge (a hidden frame on Agent
// Customs' origin), the way the runtime calls any shared read. The action is rule-based: no
// model runs, so it costs our router nothing. Only the pharmacy's public network URL is
// sent: never the search, a name, a phone number or a hold id.
//
// It is an extra signal, never a bypass:
//   DENIED  → MedicineLink does not contact that pharmacy in this search, and no hold.
//   HOLD    → asked as usual, flagged in the trace.
//   CLEARED → asked as usual.
// Whatever it says, every MedicineLink check still runs (consent per pharmacy, the file
// check, injection flags, limits). A slow, down, refusing or odd partner changes nothing:
// the search and the hold work without it, and the trace says why it was skipped.

import { findInjection } from './verify.js';

export const VERDICTS = new Set(['CLEARED', 'HOLD', 'DENIED']);
const CACHE_KEY = 'ml_trust_v1';
const CACHE_MS = 24 * 3600_000;
const MAX_TEXT = 400;

/**
 * Check one reply of inspect_agent_network against the shape we accept. Returns
 *   { status: 'cleared' | 'hold' | 'denied', verdict, summary, fingerprint, conformance }
 *   { status: 'refused', reason }       the partner said no (e.g. a local address)
 *   { status: 'invalid', reason }       not the shape we accept: ignored
 *   { status: 'injection', excerpt }    instruction-like text in what we would show: ignored
 */
export function checkReply(value, url) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { status: 'invalid', reason: 'not an object' };
  if (value.ok === false) {
    const reason = typeof value.reason === 'string' ? value.reason.slice(0, 200) : 'no reason given';
    const hit = findInjection(reason);
    return hit ? { status: 'injection', excerpt: hit } : { status: 'refused', reason };
  }
  const r = value.report;
  if (value.ok !== true || !r || typeof r !== 'object') return { status: 'invalid', reason: 'no report' };
  if (!VERDICTS.has(r.verdict)) return { status: 'invalid', reason: 'unknown verdict' };
  if (typeof r.network !== 'string' || r.network !== url) return { status: 'invalid', reason: 'report is for another address' };
  for (const k of ['summary', 'verdictTitle', 'conformance']) {
    if (r[k] !== undefined && (typeof r[k] !== 'string' || r[k].length > MAX_TEXT)) return { status: 'invalid', reason: `bad ${k}` };
  }
  if (r.fingerprint !== undefined && !/^[0-9a-f]{6,64}$/i.test(String(r.fingerprint))) return { status: 'invalid', reason: 'bad fingerprint' };
  // Only what we show is scanned: the findings quote the inspected site's own bad text.
  for (const k of ['summary', 'verdictTitle', 'conformance']) {
    const hit = findInjection(r[k]);
    if (hit) return { status: 'injection', excerpt: hit };
  }
  return {
    status: r.verdict.toLowerCase(), verdict: r.verdict,
    summary: r.summary || '', fingerprint: r.fingerprint || '', conformance: r.conformance || '',
  };
}

function readCache(storage, now) {
  try {
    const all = JSON.parse(storage?.getItem(CACHE_KEY) || '{}');
    for (const [k, v] of Object.entries(all)) if (!v || now - v.at > CACHE_MS) delete all[k];
    return all;
  } catch { return {}; }
}

/**
 * One trust checker for the page. `config` is config.json's trust_check block:
 *   { name, team, site, origin, bridge, action, timeout_ms }
 * `askConsent(info)` shows the consent card and resolves true or false.
 * `Client` is the runtime's ActionBridgeClient. `trace(entry)` adds to the agent trace.
 */
export function createTrustCheck({ config, askConsent, Client, trace = () => {}, storage = globalThis.localStorage, now = () => Date.now() }) {
  const results = new Map(); // network url → result, this search
  const seen = new Map();    // network url → result, this page visit: each site is checked at most once per visit
  const waiters = new Map(); // network url → [resolve]
  let deadline = 0;
  let lateListener = () => {};
  const timeoutMs = Number(config?.timeout_ms) || 8000;
  const who = config ? `${config.name} (${new URL(config.site).host})` : '';

  const settle = (url, result) => {
    results.set(url, result);
    seen.set(url, result);
    for (const res of waiters.get(url) || []) res(result);
    waiters.delete(url);
  };

  function remember(url, result) {
    if (!['cleared', 'hold', 'denied'].includes(result.status)) return;
    const all = readCache(storage, now());
    all[url] = { status: result.status, verdict: result.verdict, fingerprint: result.fingerprint, at: now() };
    try { storage?.setItem(CACHE_KEY, JSON.stringify(all)); } catch { /* private mode */ }
  }

  function report(peer, result, late) {
    const base = { origin: who, purpose: peer.label, partner: config.name, site: config.site };
    if (['cleared', 'hold', 'denied'].includes(result.status)) {
      trace({ type: result.status === 'cleared' ? 'partner-result' : 'partner-flag', ...base,
        purpose: `${peer.label}: ${result.verdict}${result.conformance ? ` · ${result.conformance}` : ''}${result.cached ? ' (checked earlier today)' : ''}${late ? ' (after the search started)' : ''}` });
    } else if (result.status === 'injection') {
      trace({ type: 'injection-flag', ...base, purpose: `${config.name}'s reply about ${peer.label} had instructions — ignored: "${result.excerpt}"` });
    } else {
      trace({ type: 'partner-skip', ...base, purpose: `${peer.label}: not checked (${result.reason}). MedicineLink's own checks still apply.` });
    }
  }

  /**
   * At the start of a search: ask consent once for the sites not checked recently, then
   * start the checks in the background. Resolves when the visitor has answered the card.
   */
  async function start(peers) {
    results.clear();
    if (!config || !Client || !peers.length) return;
    const cache = readCache(storage, now());
    const todo = [];
    for (const p of peers) {
      const c = cache[p.url];
      if (c) { const r = { ...c, cached: true }; settle(p.url, r); report(p, r); }
      else if (seen.has(p.url)) results.set(p.url, seen.get(p.url)); // asked already this visit: no second call
      else todo.push(p);
    }
    if (!todo.length) return;
    const allowed = await askConsent({
      // Remembered for exactly these addresses: other addresses (another place) get a new card.
      key: `trust:${config.origin}:${todo.map((p) => p.url).sort().join(' ')}`,
      title: `Ask ${config.name} to check these pharmacy sites?`,
      where: `${new URL(config.site).host} — another team's site`,
      avatar: 'AC',
      purpose: `Before MedicineLink asks them, ${config.name} checks each pharmacy site's public agent files for hidden or harmful instructions. It gets only these web addresses: ${todo.map((p) => p.url.replace(/^https?:\/\//, '')).join(', ')}. Not your search, your name or this chat.`,
    });
    if (!allowed) {
      for (const p of todo) settle(p.url, { status: 'declined', reason: 'you chose not to use the check' });
      trace({ type: 'partner-skip', origin: who, purpose: 'You chose not to use the check. MedicineLink\'s own checks still apply.' });
      return;
    }
    deadline = now() + timeoutMs;
    run(todo); // background: each pharmacy's consent waits for its own verdict, up to the deadline
  }

  async function run(todo) {
    const client = new Client(config.bridge, config.name);
    let connected = false;
    const giveUp = setTimeout(() => { if (!connected) client.dispose(); }, timeoutMs);
    giveUp.unref?.();
    const hardStop = setTimeout(() => client.dispose(), 30_000);
    hardStop.unref?.(); // late answers are cached for next time, up to 30 s
    try {
      trace({ type: 'partner-call', origin: who, purpose: `inspect ${todo.length} pharmacy site(s): only their public addresses are sent`, partner: config.name, site: config.site });
      await client.connect(false); // a hidden frame only: never a popup for a read
      connected = true;
      for (const [i, p] of todo.entries()) {
        const started = now();
        let result;
        try {
          const value = await client.request('execute', { name: config.action, args: { url: p.url }, requestId: `trust-${started}-${i}`, slyData: {} });
          result = checkReply(value, p.url);
        } catch (e) {
          result = { status: 'unavailable', reason: 'no answer' };
        }
        const late = now() > deadline;
        remember(p.url, result);
        if (!results.has(p.url)) settle(p.url, result);
        else if (result.status === 'denied') results.set(p.url, result); // a late denial still blocks the hold
        seen.set(p.url, result);
        report(p, result, late);
        if (late && result.status === 'denied') lateListener(p, result);
      }
    } catch {
      for (const p of todo) if (!results.has(p.url)) settle(p.url, { status: 'unavailable', reason: `${config.name} is unavailable right now` });
      trace({ type: 'partner-skip', origin: who, purpose: `${config.name} is unavailable right now. The search goes on with MedicineLink's own checks.` });
    } finally {
      clearTimeout(giveUp);
      clearTimeout(hardStop);
      client.dispose();
    }
  }

  /** The verdict for a pharmacy, waiting at most until the search's deadline. */
  function verdictFor(peer) {
    if (!config || !peer?.url) return Promise.resolve(null);
    if (results.has(peer.url)) return Promise.resolve(results.get(peer.url));
    if (!deadline) return Promise.resolve(null);
    return new Promise((resolve) => {
      const list = waiters.get(peer.url) || [];
      list.push(resolve);
      waiters.set(peer.url, list);
      const left = Math.max(0, deadline - now());
      setTimeout(() => {
        if (results.has(peer.url)) return;
        const r = { status: 'timeout', reason: `${config.name} did not answer in ${Math.round(timeoutMs / 1000)} s` };
        results.set(peer.url, r); // a late answer is still cached and reported
        for (const res of waiters.get(peer.url) || []) res(r);
        waiters.delete(peer.url);
        report(peer, r);
      }, left);
    });
  }

  /** Whether a pharmacy was denied entry in this search (no hold either). */
  const isDenied = (url) => results.get(url)?.status === 'denied';

  return { start, verdictFor, isDenied, onLateDenied: (fn) => { lateListener = fn; } };
}
