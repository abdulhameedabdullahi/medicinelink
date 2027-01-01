// Site safety check by another team's agent site: Agent Customs
// (https://montbaga.github.io/agent-customs/) inspects a pharmacy site's PUBLIC agent
// network: spec conformance, hidden or harmful instructions, the sites it can reach.
// Agent Customs shares this read, inspect_agent_network, with every site.
//
// When it runs:
//   - automatically, before a search asks a pharmacy site that is NOT one of our declared
//     partners (a future real pharmacy), and for every pharmacy once the visitor has opened
//     the AGENT trace in this visit;
//   - when the visitor taps "Check this pharmacy's site" on a result card.
// Each site is checked at most once per visit, and a verdict is kept for 24 hours.
//
// How it is called: through the runtime's own action bridge (a hidden frame on Agent
// Customs' origin), the way the runtime calls any shared read. The action is rule-based: no
// model runs, so it costs our router nothing. Only the pharmacy's public network URL is
// sent: never the search, a name, a phone number, a medicine, a place or a hold id.
// (The same partner is also in our network, in the site_safety agent, as the guide asks:
// see medicinelink.hocon. That path runs Agent Customs' own assistant on our router.)
//
// It is an extra signal, never a bypass, and it unlocks nothing:
//   HOLD or DENIED → a visible warning on the card; before MedicineLink asks that pharmacy,
//                    the consent card says so and "allow all" does not cover it; a hold
//                    there needs the visitor's go-ahead.
//   CLEARED        → nothing changes: every MedicineLink check still runs.
// A slow, down, refusing or odd partner changes nothing: search and hold work without it.

import { findInjection } from './verify.js';

export const VERDICTS = new Set(['CLEARED', 'HOLD', 'DENIED']);
const CACHE_KEY = 'ml_trust_v2';
const CACHE_MS = 24 * 3600_000;
const MAX_TEXT = 400;
const MAX_PROBLEM = 120;
const MAX_PROBLEMS = 3;

/**
 * Check one reply of inspect_agent_network against the shape we accept. Returns
 *   { status: 'cleared' | 'hold' | 'denied', verdict, summary, fingerprint, conformance, problems }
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
  if (value.ok !== true || !r || typeof r !== 'object' || Array.isArray(r)) return { status: 'invalid', reason: 'no report' };
  if (!VERDICTS.has(r.verdict)) return { status: 'invalid', reason: 'unknown verdict' };
  if (typeof r.network !== 'string' || r.network !== url) return { status: 'invalid', reason: 'report is for another address' };
  for (const k of ['summary', 'verdictTitle', 'conformance']) {
    if (r[k] !== undefined && (typeof r[k] !== 'string' || r[k].length > MAX_TEXT)) return { status: 'invalid', reason: `bad ${k}` };
  }
  if (r.fingerprint !== undefined && !/^[0-9a-f]{6,64}$/i.test(String(r.fingerprint))) return { status: 'invalid', reason: 'bad fingerprint' };
  if (r.findings !== undefined && !Array.isArray(r.findings)) return { status: 'invalid', reason: 'bad findings' };
  // The problems we show: Agent Customs' own finding titles, short. Their "detail" fields
  // quote the inspected site's bad text, so they are never shown.
  const problems = [];
  for (const f of r.findings || []) {
    if (problems.length >= MAX_PROBLEMS) break;
    if (!f || typeof f.title !== 'string' || !['critical', 'high', 'medium'].includes(f.severity)) continue;
    const title = f.title.replace(/\s+/g, ' ').trim().slice(0, MAX_PROBLEM);
    if (title && !problems.includes(title)) problems.push(title);
  }
  for (const text of [r.summary, r.verdictTitle, r.conformance, ...problems]) {
    const hit = findInjection(text);
    if (hit) return { status: 'injection', excerpt: hit };
  }
  return {
    status: r.verdict.toLowerCase(), verdict: r.verdict,
    summary: r.summary || '', fingerprint: r.fingerprint || '', conformance: r.conformance || '', problems,
  };
}

/** A verdict that earns a warning: the visitor decides before MedicineLink uses that site. */
export const isFlagged = (result) => result?.status === 'hold' || result?.status === 'denied';

/** The result in simple words, for the card. */
export function plainWords(result) {
  if (!result) return 'Not checked yet';
  if (result.status === 'cleared') return 'No problems found';
  if (isFlagged(result)) {
    const list = result.problems?.length ? result.problems.join('; ') : (result.summary || 'see the agent trace').slice(0, 160);
    return `Problems found: ${list}`;
  }
  if (result.status === 'declined') return 'Not checked: you chose not to';
  return 'Check unavailable right now';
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
 *   { name, site, origin, bridge, action, timeout_ms, own_origins }
 * `askConsent(info)` shows the consent card and resolves true or false.
 * `Client` is the runtime's ActionBridgeClient. `trace(entry)` adds to the agent trace.
 * `agentMode()` is true once the visitor has opened the AGENT trace this visit.
 */
export function createTrustCheck({ config, askConsent, Client, trace = () => {}, storage = globalThis.localStorage, now = () => Date.now(), agentMode = () => false }) {
  const results = new Map(); // network url → result, this search
  const seen = new Map();    // network url → result, this page visit: each site is checked at most once per visit
  const waiters = new Map(); // network url → [resolve]
  const listeners = new Set();
  let deadline = 0;
  const timeoutMs = Number(config?.timeout_ms) || 8000;
  const host = config ? new URL(config.site).host : '';
  const who = config ? `${config.name} (${host})` : '';
  const own = new Set(config?.own_origins || []);

  const settle = (url, result) => {
    results.set(url, result);
    seen.set(url, result);
    for (const res of waiters.get(url) || []) res(result);
    waiters.delete(url);
  };

  function remember(url, result) {
    if (!['cleared', 'hold', 'denied'].includes(result.status)) return;
    const all = readCache(storage, now());
    const { status, verdict, fingerprint, problems, summary } = result;
    all[url] = { status, verdict, fingerprint, problems, summary, at: now() };
    try { storage?.setItem(CACHE_KEY, JSON.stringify(all)); } catch { /* private mode */ }
  }

  function report(peer, result, late) {
    const base = { origin: who, partner: config.name, site: config.site };
    if (['cleared', 'hold', 'denied'].includes(result.status)) {
      trace({ type: result.status === 'cleared' ? 'partner-result' : 'partner-flag', ...base,
        purpose: `came back for ${peer.label}: ${result.verdict} — ${plainWords(result)}${result.cached ? ' (checked earlier today)' : ''}${late ? ' (after the search started)' : ''}` });
    } else if (result.status === 'injection') {
      trace({ type: 'injection-flag', ...base, purpose: `${config.name}'s reply about ${peer.label} had instructions — ignored: "${result.excerpt}"` });
    } else {
      trace({ type: 'partner-skip', ...base, purpose: `${peer.label}: not checked (${result.reason}). MedicineLink's own checks still apply.` });
    }
    for (const fn of listeners) fn(peer, result);
  }

  /** What we know about a site now, without calling anyone: this visit, or the 24-hour cache. */
  function known(url) {
    if (seen.has(url)) return seen.get(url);
    const c = readCache(storage, now())[url];
    return c ? { ...c, cached: true } : null;
  }

  const consentCard = (todo) => ({
    // Remembered for exactly these addresses: other addresses get a new card.
    key: `trust:${config.origin}:${todo.map((p) => p.url).sort().join(' ')}`,
    title: todo.length === 1
      ? `Ask ${config.name} (another team's site) to check this pharmacy's website for safety problems?`
      : `Ask ${config.name} (another team's site) to check these pharmacies' websites for safety problems?`,
    where: `${host} — another team's site`,
    avatar: 'AC',
    purpose: `We'll send only the website address${todo.length === 1 ? '' : 'es'}: ${todo.map((p) => p.url.replace(/^https?:\/\//, '')).join(', ')}. Not your search, your name, your phone number or where you are. It is an extra check: MedicineLink's own checks always run.`,
  });

  /**
   * Ask, then check the sites not known yet. Returns { card, done }: card resolves when the
   * visitor has answered (true if a check started), done when every check has finished.
   */
  function begin(peers) {
    const todo = [];
    for (const p of peers) {
      const k = known(p.url);
      if (k) { const fresh = !seen.has(p.url); settle(p.url, k); if (fresh) report(p, k); }
      else todo.push(p);
    }
    if (!todo.length) return { card: Promise.resolve(false), done: Promise.resolve() };
    const card = Promise.resolve(askConsent(consentCard(todo))).then((allowed) => {
      if (allowed) { deadline = now() + timeoutMs; return true; }
      for (const p of todo) settle(p.url, { status: 'declined', reason: 'you chose not to use the check' });
      trace({ type: 'partner-skip', origin: who, purpose: 'You chose not to use the check. MedicineLink\'s own checks still apply.' });
      for (const p of todo) for (const fn of listeners) fn(p, results.get(p.url));
      return false;
    }, () => false);
    const done = card.then((started) => (started ? run(todo) : undefined));
    return { card, done };
  }

  /**
   * At the start of a search: sites that are not our declared partners are checked
   * automatically, and all of them in AGENT mode. Resolves when the visitor has answered
   * the card; the checks run alongside the search.
   */
  async function start(peers) {
    results.clear();
    deadline = 0;
    if (!config || !Client) return;
    const due = peers.filter((p) => agentMode() || !own.has(p.origin));
    for (const p of peers) { const k = known(p.url); if (k) results.set(p.url, k); }
    if (due.length) await begin(due).card; // the checks then run alongside the search
  }

  /** "Check this pharmacy's site": one card, one check, the result (at most ~8 s after the card). */
  async function checkOne(peer) {
    if (!config || !Client) return null;
    const k = known(peer.url);
    if (k) { settle(peer.url, k); report(peer, k); return k; }
    const { card, done } = begin([peer]);
    if (!(await card)) return results.get(peer.url) || null;
    return Promise.race([done.then(() => seen.get(peer.url) || null), verdictFor(peer)]);
  }

  async function run(todo) {
    const client = new Client(config.bridge, config.name);
    let connected = false;
    const giveUp = setTimeout(() => { if (!connected) client.dispose(); }, timeoutMs);
    giveUp.unref?.();
    const hardStop = setTimeout(() => client.dispose(), 30_000);
    hardStop.unref?.(); // late answers are cached for next time, up to 30 s
    try {
      trace({ type: 'partner-call', origin: who, purpose: `sent ${todo.map((p) => p.url).join(', ')} — nothing else`, partner: config.name, site: config.site });
      await client.connect(false); // a hidden frame only: never a popup for a read
      connected = true;
      for (const [i, p] of todo.entries()) {
        const started = now();
        let result;
        try {
          const value = await withTimeout(client.request('execute', { name: config.action, args: { url: p.url }, requestId: `trust-${started}-${i}`, slyData: {} }), Math.max(1000, deadline - now() + 20_000));
          result = checkReply(value, p.url);
        } catch {
          result = { status: 'unavailable', reason: 'no answer' };
        }
        const late = now() > deadline;
        remember(p.url, result);
        if (!results.has(p.url) || isFlagged(result)) settle(p.url, result); // a late warning still counts
        seen.set(p.url, result);
        report(p, result, late);
      }
    } catch {
      for (const p of todo) if (!seen.has(p.url) || !results.has(p.url)) settle(p.url, { status: 'unavailable', reason: `${config.name} is unavailable right now` });
      trace({ type: 'partner-skip', origin: who, purpose: `${config.name} is unavailable right now. Search and hold go on with MedicineLink's own checks.` });
      for (const p of todo) for (const fn of listeners) fn(p, results.get(p.url));
    } finally {
      clearTimeout(giveUp);
      clearTimeout(hardStop);
      client.dispose();
    }
  }

  /** The verdict for a pharmacy, waiting at most until the check's deadline. */
  function verdictFor(peer) {
    if (!config || !peer?.url) return Promise.resolve(null);
    if (results.has(peer.url)) return Promise.resolve(results.get(peer.url));
    if (!deadline) return Promise.resolve(null);
    return new Promise((resolve) => {
      const list = waiters.get(peer.url) || [];
      list.push(resolve);
      waiters.set(peer.url, list);
      const left = Math.max(0, deadline - now());
      const t = setTimeout(() => {
        if (results.has(peer.url)) return;
        const r = { status: 'timeout', reason: `${config.name} did not answer in ${Math.round(timeoutMs / 1000)} s` };
        results.set(peer.url, r); // a late answer is still cached and reported
        if (!seen.has(peer.url)) seen.set(peer.url, r);
        for (const res of waiters.get(peer.url) || []) res(r);
        waiters.delete(peer.url);
        report(peer, r);
      }, left);
      t.unref?.();
    });
  }

  return {
    start, checkOne, verdictFor, known,
    isFlagged: (url) => isFlagged(results.get(url) || known(url)),
    onResult: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

function withTimeout(promise, ms) {
  let t;
  return Promise.race([promise, new Promise((_, reject) => { t = setTimeout(() => reject(new Error('timeout')), ms); t.unref?.(); })]).finally(() => clearTimeout(t));
}
