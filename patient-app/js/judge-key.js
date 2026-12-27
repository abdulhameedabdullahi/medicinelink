// A hackathon judge's own provider key, set on judges.html (linked from nowhere).
// Visitors never need it: MedicineLink pays for the default model route.
//
// Where the key goes: only to the base URL of the preset the judge picked (or the
// custom https base URL they typed). The runtime sends it there as the router override;
// it never goes to MedicineLink's own router (selectTopRouter in runtime/engine.js and
// the check in sanitize() below both refuse that).
import { OtariConnect } from '../runtime/otari-connect.js';
import { OpenRouterConnect } from '../runtime/openrouter-connect.js';

const STORAGE_KEY = 'ml_settings';

export const PRESETS = {
  otari: { label: 'Otari (US)', baseUrl: OtariConnect.ROUTER, model: OtariConnect.MODEL },
  'otari-eu': { label: 'Otari (EU)', baseUrl: OtariConnect.EU_ROUTER, model: OtariConnect.MODEL },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  openrouter: { label: 'OpenRouter', baseUrl: OpenRouterConnect.ROUTER, model: OpenRouterConnect.MODEL },
  anthropic: { label: 'Anthropic (OpenAI-compatible endpoint)', baseUrl: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5' },
  custom: { label: 'Custom OpenAI-compatible endpoint', baseUrl: '', model: '' },
};

/** The site's own router, which takes no visitor key. Read from the manifest. */
export async function ownRouter() {
  try {
    const m = await (await fetch(new URL('../agent-manifest.json', import.meta.url))).json();
    return String(m?.llm_router?.base_url || '').replace(/\/$/, '');
  } catch {
    return '';
  }
}

/**
 * Check a base URL a judge typed. https only (http only for this computer, for tests),
 * no credentials or query in it, and never the site's own router.
 * :return: The normalised URL without a trailing slash.
 * :raises Error: With a reason the page shows.
 */
export function sanitizeBaseUrl(raw, ownRouterUrl = '') {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw new Error('Enter a full base URL, such as https://api.example.com/v1'); }
  const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) throw new Error('The base URL must start with https://');
  if (u.username || u.password || u.search || u.hash) throw new Error('Leave credentials, ? and # out of the base URL.');
  const clean = `${u.origin}${u.pathname}`.replace(/\/$/, '');
  if (ownRouterUrl && clean === ownRouterUrl.replace(/\/$/, '')) {
    throw new Error("That is MedicineLink's own route, which takes no key. Pick your provider's URL.");
  }
  return clean;
}

export function getSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSettings({ preset, baseUrl, model, key }) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ preset, baseUrl, model, key }));
}

export function deleteSettings() {
  localStorage.removeItem(STORAGE_KEY);
  // Also forget what the runtime's own key store (runtime/byok.js) may hold from an
  // earlier build, whose chat panel had a key field.
  for (const store of [localStorage, sessionStorage]) {
    try {
      for (const k of Object.keys(store)) if (k.startsWith('nsweb-byok-')) store.removeItem(k);
    } catch { /* storage blocked */ }
  }
}

/** The saved base URL, also for settings saved by the older Developer settings form. */
function savedBaseUrl(s) {
  if (s.baseUrl) return s.baseUrl;
  if (s.provider && PRESETS[s.provider]) return PRESETS[s.provider].baseUrl;
  return '';
}

/** Boot options for runtime/index.js boot(): empty unless a judge saved a key. */
export function byokBootOptions() {
  const s = getSettings();
  const baseUrl = savedBaseUrl(s);
  if (!s.key || !baseUrl) return {};
  return { byokKey: s.key, router: baseUrl, model: s.model || '' };
}

/** One tiny chat completion straight to the chosen provider. */
export async function testConnection(baseUrl, model, key) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` };
  if (/^https:\/\/openrouter\.ai\//.test(baseUrl)) {
    headers['HTTP-Referer'] = location.origin;
    headers['X-Title'] = 'MedicineLink';
  }
  const r = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'Reply with one word: ok' }], max_tokens: 5 }),
  });
  if (!r.ok) {
    const err = await r.json().catch(() => null);
    throw new Error(err?.error?.message || `HTTP ${r.status}`);
  }
  return true;
}
