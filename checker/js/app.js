/**
 * NAFDAC Checker — client-side lookup against register.json
 *
 * Also serves as a site action for the nafdac_checker network
 * when called from the patient app via the agentic runtime (Phase 1).
 */

import { lookupProduct, looksLikeNafdacNumber } from './lookup.js';
import { registerStatusLabel, registerSourceLine } from '../brand/register-wording.js';

let registerData = null;

async function loadRegister() {
  if (registerData) return registerData;
  const r = await fetch('./data/register.json');
  if (!r.ok) throw new Error(`register.json returned ${r.status}`);
  registerData = await r.json();
  return registerData;
}

function renderResult(result, query) {
  const section = document.getElementById('result-section');
  const card = document.getElementById('result-card');
  section.classList.remove('hidden');

  const statusClass = `status-${result.status}`;
  const label = registerStatusLabel(registerData, result.status);

  let matchHtml = '';
  if (result.matches?.length) {
    matchHtml = `<ul class="match-list">` + result.matches.map(m => {
      const rows = [
        m.nafdac_number ? `<dt>NAFDAC no.</dt><dd class="mono">${esc(m.nafdac_number)}</dd>` : '',
        (m.active_ingredient || m.strength || m.form)
          ? `<dt>Formulation</dt><dd>${[m.active_ingredient, m.strength, m.form].filter(Boolean).map(esc).join(' ')}</dd>`
          : '',
        m.holder ? `<dt>Holder</dt><dd>${esc(m.holder)}</dd>` : '',
        m.status === 'expired' && m.expiry ? `<dt>Expired</dt><dd class="text-err">${esc(m.expiry)}</dd>` : '',
      ].filter(Boolean).join('');
      return `<li class="match-item">
        <p class="match-name">${esc(m.product_name)}</p>
        ${rows ? `<dl class="kv-grid">${rows}</dl>` : ''}
      </li>`;
    }).join('') + `</ul>`;
  } else if (result.status === 'not_found') {
    matchHtml = `<p class="no-match">No match found for "${esc(query)}" in the register snapshot.</p>`;
  }

  card.innerHTML = `
    <div class="result-status">
      <span class="status-badge ${esc(statusClass)}">${esc(label)}</span>
      <span class="result-query">for: ${esc(query)}</span>
    </div>
    ${matchHtml}
    <p class="snapshot-line">${esc(registerSourceLine(registerData))}</p>`;
}

async function handleCheck(event) {
  event.preventDefault();
  const input = document.getElementById('check-input').value.trim();
  if (!input) return;

  const btn = event.target.querySelector('[type=submit]');
  btn.disabled = true;
  btn.textContent = 'Checking…';

  try {
    await loadRegister();

    // A NAFDAC number (A11-0554, A4-0021, 04-5678), else a product name.
    const isNafdac = looksLikeNafdacNumber(input);

    const args = isNafdac
      ? { nafdac_number: input.trim().replace(/[\u2013\u2014]/g, '-') }
      : { medicine: input.trim() };

    const result = lookupProduct(registerData, args);
    renderResult(result, input);

  } catch (e) {
    const section = document.getElementById('result-section');
    const card = document.getElementById('result-card');
    section.classList.remove('hidden');
    card.innerHTML = `<div class="status-badge status-error">Not checked</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check';
  }
}

async function init() {
  document.getElementById('check-form').addEventListener('submit', handleCheck);

  try {
    const reg = await loadRegister();
    const line = registerSourceLine(reg);
    document.getElementById('register-source').textContent = line;
    document.getElementById('footer-register-source').textContent = line;
  } catch (e) {
    document.getElementById('register-source').textContent = 'The register could not load.';
  }
}

init();

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
