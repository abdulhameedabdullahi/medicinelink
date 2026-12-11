/**
 * Pharmacy site app — renders stock grid and powers the assistant chat.
 *
 * The assistant chat calls this pharmacy's own network (pharmacy.network.json).
 * Agent calling stubs out nsdeploy in Phase 1.
 */

const STORAGE_KEY = 'ml_pharm_settings';

// ── Stock grid ────────────────────────────────────────────────────────────────

async function loadAndRenderStock() {
  const grid = document.getElementById('stock-grid');
  if (!grid) return;
  try {
    const r = await fetch('./stock.json');
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    const data = await r.json();
    grid.innerHTML = '';
    const privacy = data.privacy || {};
    if (privacy.listing === 'categories') {
      renderCategoryView(data.items, grid);
    } else {
      for (const item of data.items) {
        grid.appendChild(buildStockCard(item));
      }
      if (!data.items.length) grid.innerHTML = '<p class="text-muted">No stock data available yet.</p>';
    }
  } catch (e) {
    grid.innerHTML = `<p style="color:#dc2626">Could not load stock: ${e.message}</p>`;
  }
}

function renderCategoryView(items, grid) {
  const byForm = {};
  for (const item of items) {
    const form = item.form || 'other';
    if (!byForm[form]) byForm[form] = { form, total: 0, available: 0 };
    byForm[form].total++;
    if (item.availability !== 'out') byForm[form].available++;
  }
  const cats = Object.values(byForm);
  if (!cats.length) {
    grid.innerHTML = '<p class="text-muted">No stock data available yet.</p>';
    return;
  }
  for (const cat of cats) {
    const card = document.createElement('div');
    card.className = 'stock-card';
    const label = cat.form === 'other'
      ? 'Other forms'
      : cat.form.charAt(0).toUpperCase() + cat.form.slice(1) + 's';
    card.innerHTML = `
      <div class="stock-card-name">${esc(label)}</div>
      <div class="stock-card-row">
        <span class="stock-pill stock-${cat.available > 0 ? 'plenty' : 'out'}">${cat.available > 0 ? cat.available + ' available' : 'None in stock'}</span>
      </div>
      <div class="stock-card-strength">${cat.total} product${cat.total !== 1 ? 's' : ''} · ask the assistant for specific medicines</div>`;
    grid.appendChild(card);
  }
}

function buildStockCard(item) {
  const card = document.createElement('div');
  card.className = 'stock-card';
  const avail = item.availability || 'unknown';
  card.innerHTML = `
    <div class="stock-card-name">${esc(item.medicine_name)}${item.brand ? ` <small>(${esc(item.brand)})</small>` : ''}</div>
    <div class="stock-card-strength">${esc(item.strength || '')} ${esc(item.form || '')}</div>
    <div class="stock-card-row">
      <span class="stock-pill stock-${esc(avail)}">${stockLabel(avail)}</span>
      ${priceDisplay(item)}
    </div>
    ${item.prescription_only ? '<div style="margin-top:6px"><span class="rx-tag">Rx required</span></div>' : ''}`;
  return card;
}

function priceDisplay(item) {
  if (item.price_policy === 'hidden') return '<span class="price-on-request">Price on request</span>';
  if (item.price_range) return `<span>${esc(item.price_range)}</span>`;
  if (item.price_ngn) return `<span>₦${Number(item.price_ngn).toLocaleString()}</span>`;
  return '';
}

// ── Settings ──────────────────────────────────────────────────────────────────

function getSettings() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}
function saveSettings(s) { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); updateChatKeyStatus(); }

function updateChatKeyStatus() {
  const { key } = getSettings();
  const el = document.getElementById('chat-key-status');
  const chatInput = document.getElementById('chat-input');
  const chatSend = document.getElementById('btn-chat-send');
  if (!el) return;
  if (key) {
    el.textContent = 'Key set ✓';
    el.className = 'key-pill-sm key-ok';
    if (chatInput) chatInput.disabled = false;
    if (chatSend) chatSend.disabled = false;
  } else {
    el.innerHTML = `No key set — <button class="btn-link-sm" id="btn-chat-settings">add one</button>`;
    el.className = 'key-pill-sm key-missing';
    if (chatInput) chatInput.disabled = true;
    if (chatSend) chatSend.disabled = true;
    document.getElementById('btn-chat-settings')?.addEventListener('click', promptForKey);
  }
}

function promptForKey() {
  const key = prompt('Paste your OpenRouter or OpenAI API key:');
  if (!key) return;
  const provider = key.startsWith('sk-or-') ? 'openrouter' : 'openai';
  saveSettings({ key, provider, model: provider === 'openrouter' ? 'openai/gpt-4o-mini' : 'gpt-4o-mini' });
}

// ── Chat / assistant ──────────────────────────────────────────────────────────

const chatMessages = document.getElementById('chat-messages');

function appendMessage(text, role) {
  if (!chatMessages) return;
  const div = document.createElement('div');
  div.className = `chat-msg chat-msg-${role}`;
  div.textContent = text;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

async function handleChat(event) {
  event.preventDefault();
  const input = document.getElementById('chat-input');
  const query = input?.value.trim();
  if (!query) return;
  input.value = '';
  input.disabled = true;

  appendMessage(query, 'user');

  try {
    const [networkRes, stockRes] = await Promise.all([
      fetch('./pharmacy.network.json'),
      fetch('./stock.json'),
    ]);
    const network = networkRes.ok ? await networkRes.json() : null;
    const stockData = stockRes.ok ? await stockRes.json() : null;
    const privacy = stockData?.privacy || {};

    const priceNote = privacy.show_price === 'hidden'
      ? ' Price information is not shared online — please call or visit.'
      : privacy.show_price === 'range'
      ? ' I can share a price range; for the exact price please call us.'
      : '';

    const reply = network
      ? `I can check our stock for you.${priceNote} (Agent runtime not yet connected — Phase 1 task. Network loaded: ${network.agents?.length} agents.)`
      : 'Could not load the pharmacy network.';

    appendMessage(reply, 'agent');
  } catch (e) {
    appendMessage(`Error: ${e.message}`, 'error');
  } finally {
    if (input) { input.disabled = false; input.focus(); }
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────

loadAndRenderStock();
updateChatKeyStatus();

document.getElementById('chat-form')?.addEventListener('submit', handleChat);

function stockLabel(a) {
  return { plenty: 'In stock', few: 'Few left', out: 'Out of stock' }[a] ?? 'Unknown';
}
function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
