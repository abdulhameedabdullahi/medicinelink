const STORAGE_KEY = 'ml_settings';

const DEFAULT_MODELS = {
  openrouter: 'openai/gpt-4o-mini',
  openai: 'gpt-4o-mini',
};

export const API_BASE = {
  openrouter: 'https://openrouter.ai/api/v1',
  openai: 'https://api.openai.com/v1',
};

export function getSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSettings(settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  document.dispatchEvent(new CustomEvent('settings-changed', { detail: settings }));
}

export function deleteSettings() {
  localStorage.removeItem(STORAGE_KEY);
  document.dispatchEvent(new CustomEvent('settings-changed', { detail: {} }));
}

// The visitor's provider endpoint, key and model for the agent runtime. The key is
// only ever sent to the provider base URL chosen here, never to our router.
export function byokBootOptions() {
  const s = getSettings();
  if (!s.key) return {};
  return { byokKey: s.key, router: API_BASE[s.provider] || API_BASE.openrouter, model: s.model || '' };
}

export async function testKey(provider, model, key) {
  const base = API_BASE[provider] || API_BASE.openrouter;
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${key}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'MedicineLink';
  }

  const body = JSON.stringify({
    model: model || DEFAULT_MODELS[provider] || 'gpt-4o-mini',
    messages: [{ role: 'user', content: 'Reply with one word: ok' }],
    max_tokens: 5,
  });

  const r = await fetch(`${base}/chat/completions`, { method: 'POST', headers, body });
  if (!r.ok) {
    const err = await r.json().catch(() => ({ error: { message: r.statusText } }));
    throw new Error(err?.error?.message || `HTTP ${r.status}`);
  }
  return true;
}

// ── Settings UI ──────────────────────────────────────────────────────────────

let overlayEl, formEl, providerEl, modelEl, keyEl, testResultEl;

export function initSettings() {
  overlayEl = document.getElementById('settings-overlay');
  formEl = document.getElementById('settings-form');
  providerEl = document.getElementById('provider-select');
  modelEl = document.getElementById('model-input');
  keyEl = document.getElementById('key-input');
  testResultEl = document.getElementById('key-test-result');

  const settings = getSettings();
  if (settings.provider) providerEl.value = settings.provider;
  if (settings.model) modelEl.value = settings.model;

  providerEl.addEventListener('change', () => {
    if (!modelEl.value) modelEl.placeholder = `e.g. ${DEFAULT_MODELS[providerEl.value]}`;
  });

  document.getElementById('btn-test-key').addEventListener('click', async () => {
    testResultEl.textContent = 'Testing…';
    testResultEl.className = 'key-test-result';
    try {
      await testKey(providerEl.value, modelEl.value, keyEl.value);
      testResultEl.textContent = '✓ Connection works';
      testResultEl.className = 'key-test-result ok';
    } catch (e) {
      testResultEl.textContent = `✗ ${e.message}`;
      testResultEl.className = 'key-test-result fail';
    }
  });

  document.getElementById('btn-save-key').addEventListener('click', () => {
    const key = keyEl.value.trim();
    if (!key) { testResultEl.textContent = 'Enter a key first.'; testResultEl.className = 'key-test-result fail'; return; }
    saveSettings({ provider: providerEl.value, model: modelEl.value.trim() || DEFAULT_MODELS[providerEl.value], key });
    testResultEl.textContent = '✓ Saved';
    testResultEl.className = 'key-test-result ok';
    keyEl.value = '';
  });

  document.getElementById('btn-delete-key').addEventListener('click', () => {
    if (!confirm('Delete your saved API key?')) return;
    deleteSettings();
    keyEl.value = '';
    testResultEl.textContent = 'Key deleted.';
    testResultEl.className = 'key-test-result';
    closeSettings();
  });

  document.getElementById('btn-close-settings').addEventListener('click', closeSettings);
  overlayEl.addEventListener('click', e => { if (e.target === overlayEl) closeSettings(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !overlayEl.classList.contains('hidden')) closeSettings(); });
}

export function openSettings() {
  const settings = getSettings();
  if (settings.provider) providerEl.value = settings.provider;
  if (settings.model) modelEl.value = settings.model;
  testResultEl.textContent = '';
  testResultEl.className = 'key-test-result';
  overlayEl.classList.remove('hidden');
  keyEl.focus();
}

function closeSettings() {
  overlayEl.classList.add('hidden');
}
