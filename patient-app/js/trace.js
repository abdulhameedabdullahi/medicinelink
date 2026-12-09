let entries = [];
let logEl, countEl;
let searchStart = null;

export function initTrace() {
  logEl = document.getElementById('trace-log');
  countEl = document.getElementById('trace-count');
}

export function clearTrace() {
  entries = [];
  searchStart = null;
  if (logEl) logEl.innerHTML = '';
  if (countEl) countEl.textContent = '';
}

export function addTrace(entry) {
  const ts = Date.now();
  if (!searchStart) searchStart = ts;

  const enriched = { ...entry, ts, offset: ts - searchStart };
  entries.push(enriched);
  renderEntry(enriched);
  if (countEl) countEl.textContent = `${entries.length} event${entries.length !== 1 ? 's' : ''}`;
}

function renderEntry(entry) {
  if (!logEl) return;

  const row = document.createElement('div');
  row.className = 'trace-entry';

  const timeStr = `+${(entry.offset / 1000).toFixed(2)}s`;
  const typeClass = typeToClass(entry.type);

  let body = '';
  switch (entry.type) {
    case 'search-start':
      body = `query: "${esc(entry.query)}"`;
      break;
    case 'consent-prompt':
      body = `${esc(entry.origin)} — ${esc(entry.purpose)}`;
      break;
    case 'consent-granted':
      body = `${esc(entry.origin)} (${entry.scope})`;
      break;
    case 'consent-denied':
      body = `${esc(entry.origin)}`;
      break;
    case 'load-network':
      body = `${esc(entry.origin)} / ${esc(entry.name)}`;
      break;
    case 'network-loaded':
      body = `${esc(entry.origin)} / ${esc(entry.name)} — ${entry.agentCount ?? '?'} agents`;
      break;
    case 'network-error':
      body = `${esc(entry.origin)} / ${esc(entry.name)}: ${esc(entry.error)}`;
      break;
    case 'call-start':
      body = `${esc(entry.origin)} → ${esc(entry.agent)}(${JSON.stringify(entry.args ?? {})})`;
      break;
    case 'call-end':
      body = `${esc(entry.origin)} ← ${esc(entry.agent)} ${entry.duration != null ? `(${entry.duration}ms)` : ''}`;
      break;
    case 'call-error':
      body = `${esc(entry.origin)} / ${esc(entry.agent)}: ${esc(entry.error)}`;
      break;
    case 'search-end':
      body = `done`;
      break;
    default:
      body = esc(JSON.stringify(entry));
  }

  row.innerHTML = `
    <span class="trace-time">${esc(timeStr)}</span>
    <span class="trace-type ${typeClass}">${esc(entry.type)}</span>
    <span class="trace-body">${body}</span>
    ${entry.duration != null ? `<span class="trace-duration">${entry.duration}ms</span>` : ''}
  `;

  logEl.appendChild(row);
  logEl.scrollTop = logEl.scrollHeight;
}

function typeToClass(type) {
  if (type.includes('error')) return 'type-error';
  if (type.includes('consent')) return 'type-consent';
  if (type.includes('load') || type.includes('network')) return 'type-load';
  if (type.includes('call')) return 'type-call';
  return '';
}

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
