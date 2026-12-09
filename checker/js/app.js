/**
 * NAFDAC Checker — client-side lookup against register.json
 *
 * Also serves as a site action for the nafdac_checker network
 * when called from the patient app via the agentic runtime (Phase 1).
 */

let registerData = null;

async function loadRegister() {
  if (registerData) return registerData;
  const r = await fetch('./data/register.json');
  if (!r.ok) throw new Error(`register.json returned ${r.status}`);
  registerData = await r.json();
  return registerData;
}

function lookup({ nafdac_number, medicine, strength, form }) {
  if (!registerData) return { status: 'error', message: 'Register not loaded' };

  const products = registerData.products;

  // Exact NAFDAC number match
  if (nafdac_number) {
    const exact = products.filter(p => p.nafdac_number?.toLowerCase() === nafdac_number.toLowerCase());
    if (exact.length === 1) {
      return buildResult(exact[0].status === 'expired' ? 'expired' : 'registered', exact);
    }
    if (exact.length > 1) return buildResult('ambiguous', exact);
  }

  // Name match
  if (medicine) {
    const q = medicine.toLowerCase();
    let matches = products.filter(p =>
      p.product_name.toLowerCase().includes(q) ||
      p.active_ingredient?.toLowerCase().includes(q)
    );

    if (strength) {
      const sq = strength.toLowerCase().replace(/\s/g, '');
      const withStrength = matches.filter(p => p.strength?.toLowerCase().replace(/\s/g, '').includes(sq));
      if (withStrength.length) matches = withStrength;
    }

    if (form) {
      const fq = form.toLowerCase();
      const withForm = matches.filter(p => p.form?.toLowerCase() === fq);
      if (withForm.length) matches = withForm;
    }

    if (!matches.length) return buildResult('not_found', []);
    if (matches.length === 1) return buildResult(matches[0].status === 'expired' ? 'expired' : 'registered', matches);

    // All active → ambiguous; all expired → expired
    const active = matches.filter(m => m.status !== 'expired');
    if (!active.length) return buildResult('expired', matches);
    return buildResult('ambiguous', matches);
  }

  return buildResult('not_found', []);
}

function buildResult(status, matches) {
  return {
    status,
    matches: matches.map(m => ({
      nafdac_number: m.nafdac_number,
      product_name: m.product_name,
      active_ingredient: m.active_ingredient,
      strength: m.strength,
      form: m.form,
      holder: m.holder,
      status: m.status,
      expiry: m.expiry,
    })),
    snapshot_date: registerData?.snapshot_date,
    note: 'Registration status only. This confirms the product is registered with NAFDAC, not that a particular pack is genuine.',
  };
}

function renderResult(result, query) {
  const section = document.getElementById('result-section');
  const card = document.getElementById('result-card');
  section.classList.remove('hidden');

  const statusLabels = {
    registered: 'Registered',
    not_found: 'Not found',
    ambiguous: 'Multiple matches',
    expired: 'Registration expired',
    error: 'Error',
  };

  const statusClass = `status-${result.status}`;
  const label = statusLabels[result.status] ?? result.status;

  let matchHtml = '';
  if (result.matches?.length) {
    matchHtml = `<ul class="match-list">` + result.matches.map(m => `
      <li class="match-item">
        <div class="match-name">${esc(m.product_name)}</div>
        <div class="match-detail">${esc(m.active_ingredient || '')} ${esc(m.strength || '')} ${esc(m.form || '')}</div>
        <div class="match-nafdac">${esc(m.nafdac_number || '')}</div>
        <div class="match-holder">${esc(m.holder || '')}</div>
        ${m.status === 'expired' ? `<div style="color:#d97706;font-size:.8125rem;margin-top:4px">Expired: ${esc(m.expiry || '')}</div>` : ''}
      </li>`).join('') + `</ul>`;
  } else if (result.status === 'not_found') {
    matchHtml = `<p style="color:#64748b;font-size:.9375rem">No match found for "${esc(query)}" in this register snapshot.</p>`;
  }

  card.innerHTML = `
    <div class="result-status">
      <span class="status-badge ${esc(statusClass)}">${esc(label)}</span>
      <span style="font-size:.875rem;color:#64748b">for: ${esc(query)}</span>
    </div>
    ${matchHtml}
    ${result.snapshot_date ? `<p class="snapshot-line">Snapshot date: ${esc(result.snapshot_date)}</p>` : ''}`;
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

    // Try to detect NAFDAC number pattern
    const nafdacPattern = /^[A-Z]\d[-–]\d{4,}$/i;
    const isNafdac = nafdacPattern.test(input.trim());

    const args = isNafdac
      ? { nafdac_number: input.trim() }
      : { medicine: input.trim() };

    const result = lookup(args);
    renderResult(result, input);

  } catch (e) {
    const section = document.getElementById('result-section');
    const card = document.getElementById('result-card');
    section.classList.remove('hidden');
    card.innerHTML = `<div class="status-badge status-error">Error: ${esc(e.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Check';
  }
}

async function init() {
  document.getElementById('check-form').addEventListener('submit', handleCheck);

  try {
    const reg = await loadRegister();
    const date = reg.snapshot_date;
    document.getElementById('snapshot-date-display').textContent = date || 'unknown';
    document.getElementById('footer-snapshot-date').textContent = date || 'unknown';
  } catch (e) {
    document.getElementById('snapshot-date-display').textContent = 'could not load';
  }
}

init();

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
