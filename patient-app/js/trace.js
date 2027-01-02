let entries = [];
let logEl, countEl, liveTagEl, emptyMsgEl, drawerEl;
let searchStart = null;

export function initTrace() {
  drawerEl   = document.getElementById('trace-drawer');
  logEl      = document.getElementById('trace-log');
  countEl    = document.getElementById('trace-count');
  liveTagEl  = document.getElementById('trace-live-tag');
  emptyMsgEl = document.getElementById('trace-empty-msg');

  document.getElementById('btn-close-trace')?.addEventListener('click', closeTrace);
  drawerEl?.addEventListener('click', e => { if (e.target === drawerEl) closeTrace(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && drawerEl && !drawerEl.classList.contains('hidden')) closeTrace();
  });
}

let agentMode = false;
/** True once the visitor has opened the AGENT trace in this visit. */
export const agentModeOn = () => agentMode;

export function openTrace() {
  agentMode = true;
  document.dispatchEvent(new CustomEvent('ml-agent-mode'));
  drawerEl?.classList.remove('hidden');
  document.getElementById('btn-close-trace')?.focus();
}

export function closeTrace() {
  drawerEl?.classList.add('hidden');
}

export function clearTrace() {
  entries = [];
  searchStart = null;
  if (logEl) logEl.innerHTML = '';
  if (countEl) countEl.textContent = '';
  setLive(false);
  updateEmpty();
}

export function setLive(live) {
  liveTagEl?.classList.toggle('hidden', !live);
}

export function addTrace(entry) {
  const ts = Date.now();
  if (!searchStart) searchStart = ts;

  const enriched = { ...entry, ts, offset: ts - searchStart };
  entries.push(enriched);
  renderEntry(enriched);
  if (countEl) countEl.textContent = `${entries.length}`;
  updateEmpty();
  updateNetworkDiagram(enriched);
}

function updateEmpty() {
  if (!emptyMsgEl) return;
  emptyMsgEl.classList.toggle('hidden', entries.length > 0);
}

function updateNetworkDiagram(entry) {
  if (entry.type !== 'call-start') return;
  const linesEl = document.getElementById('tnd-lines');
  const agentsEl = document.getElementById('tnd-agents');
  if (!linesEl || !agentsEl || !entry.agent) return;

  const agentLower = String(entry.agent).toLowerCase();
  const nodes = agentsEl.querySelectorAll('.tnd-node[data-agent]');
  nodes.forEach((n, i) => {
    const slot = n.dataset.agent.toLowerCase();
    if (agentLower === slot || agentLower.includes(slot) || slot.includes(agentLower)) {
      n.classList.add('tnd-node--active');
      const lines = linesEl.querySelectorAll('.tnd-line');
      if (lines[i]) lines[i].classList.add('tnd-line--active');
    }
  });
}

function renderEntry(entry) {
  if (!logEl) return;

  const row = document.createElement('div');
  row.className = 'trace-entry';

  const timeStr = `+${(entry.offset / 1000).toFixed(2)}s`;
  const typeClass = typeToClass(entry.type);
  const body = buildBody(entry);
  const expandData = entry.type === 'call-start' || entry.type === 'call-end'
    ? JSON.stringify({ ...entry, ts: undefined, offset: undefined }, null, 2)
    : null;

  row.innerHTML = `
    <span class="trace-time">${esc(timeStr)}</span>
    <span class="trace-type ${typeClass}">${esc(entry.type)}</span>
    <span class="trace-body">${body}</span>
    ${entry.duration != null ? `<span class="trace-duration">${esc(entry.duration)}ms</span>` : '<span></span>'}
    ${expandData ? `<pre class="trace-entry-expanded">${esc(expandData)}</pre>` : ''}
  `;

  if (expandData) {
    row.addEventListener('click', () => row.classList.toggle('expanded'));
    row.setAttribute('title', 'Click to expand');
  }

  logEl.appendChild(row);
  logEl.scrollTop = logEl.scrollHeight;
}

function buildBody(entry) {
  switch (entry.type) {
    case 'search-start':  return `query: "${esc(entry.query)}"`;
    case 'consent-prompt': return `${esc(entry.origin)} — ${esc(entry.purpose)}`;
    case 'consent-granted': return `${esc(entry.origin)} (${esc(entry.scope)})`;
    case 'consent-denied': return `${esc(entry.origin)}${entry.purpose ? ` — ${esc(entry.purpose)}` : ''}`;
    case 'load-network':  return `${esc(entry.origin)} / ${esc(entry.name)}`;
    case 'network-loaded': return `${esc(entry.origin)} / ${esc(entry.name)} — ${esc(entry.agentCount ?? '?')} agents`;
    case 'network-error': return `${esc(entry.origin)} / ${esc(entry.name)}: ${esc(entry.error)}`;
    case 'call-start':    return `${esc(entry.origin)} → ${esc(entry.agent)}`;
    case 'call-end':      return `${esc(entry.origin)} ← ${esc(entry.agent)} ${entry.duration != null ? `(${esc(entry.duration)}ms)` : ''}`;
    case 'call-error':    return `${esc(entry.origin)} / ${esc(entry.agent)}: ${esc(entry.error)}`;
    case 'search-end':    return `done`;
    case 'tool':          return `${esc(entry.origin)} · ${esc(entry.agent)} ran`;
    case 'tool-error':    return `${esc(entry.origin)} · ${esc(entry.agent)} failed`;
    case 'injection-flag': return `Flagged: ${esc(entry.origin)} — ${esc(entry.purpose)}`;
    // Another team's agent site (the trust check): its name and site, then what happened.
    case 'partner-call':
    case 'partner-result':
    case 'partner-flag':
    case 'partner-skip':
      return `<span class="trace-partner">Another team: ${esc(entry.origin)}</span> — ${esc(entry.purpose)}`;
    default:
      if (entry.purpose || entry.origin) return `${esc(entry.origin || '')}${entry.purpose ? ` — ${esc(entry.purpose)}` : ''}${entry.error ? `: ${esc(entry.error)}` : ''}`;
      return esc(JSON.stringify({ ...entry, ts: undefined, offset: undefined }));
  }
}

function typeToClass(type) {
  if (type.includes('error') || type.includes('injection') || type.includes('mismatch')) return 'type-error';
  if (type === 'partner-flag') return 'type-error';
  if (type.startsWith('partner')) return 'type-partner';
  if (type.startsWith('hold')) return 'type-consent';
  if (type.includes('consent')) return 'type-consent';
  if (type.includes('load') || type.includes('network')) return 'type-load';
  if (type.includes('call')) return 'type-call';
  return '';
}

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
