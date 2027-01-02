/**
 * AgentLens web UI — browser version of the CLI checks.
 * Runs the same check logic against a live URL via CORS fetch.
 */

import { runAllChecks } from '../../src/checks.js';

const form = document.getElementById('scan-form');
const urlInput = document.getElementById('url-input');
const btnScan = document.getElementById('btn-scan');
const reportSection = document.getElementById('report-section');

async function fetchText(url) {
  const r = await fetch(url, { mode: 'cors' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

async function handleScan(event) {
  event.preventDefault();
  const url = urlInput.value.trim();
  if (!url) return;

  btnScan.disabled = true;
  btnScan.textContent = 'Scanning…';
  reportSection.classList.remove('hidden');
  clearReport();
  document.getElementById('report-url').textContent = url;

  try {
    const base = url.endsWith('/') ? url.slice(0, -1) : url;
    let manifestText = null;
    const networks = {};

    try {
      manifestText = await fetchText(`${base}/agent-manifest.json`);
      const manifest = JSON.parse(manifestText);
      for (const net of manifest.networks ?? []) {
        try { networks[net.hocon] = await fetchText(`${base}/${net.hocon}`); }
        catch { networks[net.hocon] = null; }
      }
    } catch {}

    const results = await runAllChecks(base, { manifestText, networks });
    renderReport(results);

  } catch (e) {
    document.getElementById('report-url').textContent += ` — Error: ${e.message}`;
  } finally {
    btnScan.disabled = false;
    btnScan.textContent = 'Scan';
  }
}

function renderReport(results) {
  const groups = { fail: [], warn: [], pass: [] };
  for (const r of results) groups[r.status]?.push(r);

  const summary = document.getElementById('report-summary');
  summary.innerHTML = ['fail','warn','pass'].map(s => `
    <span class="summary-pill summary-${s}">${groups[s].length} ${s}</span>`).join('');

  for (const status of ['fail', 'warn', 'pass']) {
    const group = document.getElementById(`report-${status}`);
    const list = document.getElementById(`list-${status}`);
    const count = document.getElementById(`count-${status}`);
    if (!groups[status].length) { group.classList.add('hidden'); continue; }
    group.classList.remove('hidden');
    count.textContent = groups[status].length;
    list.innerHTML = groups[status].map(r => `
      <div class="check-item">
        <span class="sev-pill sev-${status}">${status}</span>
        <span class="check-item-id">[${esc(r.id)}]</span>
        <span class="check-item-msg">${esc(r.message)}</span>
        ${r.file ? `<div class="check-item-meta">${esc(r.file)}${r.field ? ' → ' + esc(r.field) : ''}</div>` : ''}
        ${r.fix ? `<div class="check-item-fix">Fix: ${esc(r.fix)}</div>` : ''}
      </div>`).join('');
  }
}

function clearReport() {
  for (const status of ['fail','warn','pass']) {
    document.getElementById(`report-${status}`).classList.add('hidden');
    document.getElementById(`list-${status}`).innerHTML = '';
  }
  document.getElementById('report-summary').innerHTML = '';
}

form.addEventListener('submit', handleScan);

document.querySelectorAll('.btn-example-url').forEach(btn => {
  btn.addEventListener('click', () => { urlInput.value = btn.dataset.url; urlInput.focus(); });
});

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
