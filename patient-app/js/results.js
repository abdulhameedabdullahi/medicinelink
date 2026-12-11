export function renderResults(results, tbody) {
  tbody.innerHTML = '';

  if (!results || results.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td colspan="7" class="empty-state">None of the pharmacies has this in stock right now. Try a wider area.</td>`;
    tbody.appendChild(tr);
    return;
  }

  for (const r of results) {
    tbody.appendChild(buildRow(r));
  }
}

function buildRow(r) {
  const tr = document.createElement('tr');

  if (r.skipped) {
    tr.innerHTML = `
      <td class="col-pharmacy"><strong>${esc(r.pharmacy_name || r.pharmacy_id)}</strong></td>
      <td colspan="5" class="tag-skipped">Skipped — you declined access to this pharmacy</td>
      <td></td>`;
    return tr;
  }

  if (r.error) {
    const isTimeout = r.error.toLowerCase().includes('timeout') || r.error.includes('No answer');
    tr.innerHTML = `
      <td class="col-pharmacy"><strong>${esc(r.pharmacy_name || r.pharmacy_id)}</strong></td>
      <td colspan="5" class="${isTimeout ? 'tag-timeout' : 'tag-error'}">${esc(r.error)}</td>
      <td></td>`;
    return tr;
  }

  if (!r.found || !r.items || r.items.length === 0) {
    tr.innerHTML = `
      <td class="col-pharmacy">
        <strong>${esc(r.pharmacy_name || r.pharmacy_id)}</strong>
        ${r.demo ? '<span class="tag-demo">Sample data</span>' : ''}
        ${r.address ? `<div class="col-pharmacy-sub">${esc(r.address)}</div>` : ''}
      </td>
      <td><span class="stock-badge stock-out">Out of stock</span></td>
      <td>—</td>
      <td>${r.distance_km != null ? r.distance_km.toFixed(1) + ' km' : '—'}</td>
      <td>${formatAge(r.last_updated)}</td>
      <td><span class="nafdac-badge nafdac-unknown">Not checked</span></td>
      <td></td>`;
    return tr;
  }

  const item = r.items[0];
  tr.innerHTML = `
    <td class="col-pharmacy">
      <strong>${esc(r.pharmacy_name || r.pharmacy_id)}</strong>
      ${r.demo ? '<span class="tag-demo">Sample data</span>' : ''}
      ${r.address ? `<div class="col-pharmacy-sub">${esc(r.address)}</div>` : ''}
    </td>
    <td class="col-stock">
      <span class="stock-badge stock-${esc(item.availability || 'unknown')}">${stockLabel(item.availability)}</span>
      ${item.prescription_only ? '<br><span class="tag-rx">Prescription needed</span>' : ''}
    </td>
    <td class="col-price">${formatItemPrice(item)}</td>
    <td class="col-distance">${r.distance_km != null ? r.distance_km.toFixed(1) + ' km' : '—'}</td>
    <td class="col-updated">${formatAge(r.last_updated)}</td>
    <td class="col-nafdac">
      <span class="nafdac-badge nafdac-${esc(r.nafdac_status || 'unknown')}">${nafdacLabel(r.nafdac_status)}</span>
    </td>
    <td class="col-actions">
      <button
        class="btn btn-sm btn-secondary btn-reserve"
        data-pharmacy-id="${esc(r.pharmacy_id)}"
        data-pharmacy-name="${esc(r.pharmacy_name || r.pharmacy_id)}"
        data-pharmacy-phone="${esc(r.phone || '')}"
        data-pharmacy-whatsapp="${esc(r.whatsapp || '')}"
        data-medicine="${esc(item.medicine_name)}"
        data-strength="${esc(item.strength || '')}"
        data-form="${esc(item.form || '')}"
        data-price="${esc(item.price_policy === 'hidden' ? '' : (item.price_range || (item.price_ngn != null ? String(item.price_ngn) : '')))}">
        Reserve
      </button>
    </td>`;

  return tr;
}

export function applySort(results, mode) {
  const copy = [...results];
  copy.sort((a, b) => {
    if (a.skipped && !b.skipped) return 1;
    if (!a.skipped && b.skipped) return -1;
    if (a.error && !b.error) return 1;
    if (!a.error && b.error) return -1;

    if (mode === 'price') {
      const pa = a.items?.[0]?.price_ngn ?? Infinity;
      const pb = b.items?.[0]?.price_ngn ?? Infinity;
      return pa - pb;
    }
    if (mode === 'distance') {
      const da = a.distance_km ?? Infinity;
      const db = b.distance_km ?? Infinity;
      return da - db;
    }
    if (mode === 'freshness') {
      const ta = a.last_updated ? new Date(a.last_updated).getTime() : 0;
      const tb = b.last_updated ? new Date(b.last_updated).getTime() : 0;
      return tb - ta;
    }

    // default: in-stock → registered → distance → price
    const aIn = a.found && a.items?.[0]?.availability !== 'out' ? 0 : 1;
    const bIn = b.found && b.items?.[0]?.availability !== 'out' ? 0 : 1;
    if (aIn !== bIn) return aIn - bIn;

    const aReg = a.nafdac_status === 'registered' ? 0 : 1;
    const bReg = b.nafdac_status === 'registered' ? 0 : 1;
    if (aReg !== bReg) return aReg - bReg;

    const da = a.distance_km ?? Infinity;
    const db = b.distance_km ?? Infinity;
    if (da !== db) return da - db;

    const pa = a.items?.[0]?.price_ngn ?? Infinity;
    const pb = b.items?.[0]?.price_ngn ?? Infinity;
    return pa - pb;
  });
  return copy;
}

export function applyFilter(results, mode) {
  if (mode === 'instock') {
    return results.filter(r => !r.skipped && !r.error && r.found && r.items?.[0]?.availability !== 'out');
  }
  return results;
}

export function renderParsedChips(parsed, container) {
  container.innerHTML = '';
  const fields = [
    { label: 'medicine', key: 'medicine_name' },
    { label: 'strength', key: 'strength' },
    { label: 'form', key: 'form' },
    { label: 'area', key: 'area' },
  ];
  for (const { label, key } of fields) {
    if (parsed[key]) {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.innerHTML = `<span class="chip-label">${label}:</span>${esc(parsed[key])}`;
      container.appendChild(chip);
    }
  }
}

function formatItemPrice(item) {
  if (!item) return '—';
  if (item.price_policy === 'hidden') return '<span class="price-on-request">Price on request</span>';
  if (item.price_range) return esc(item.price_range);
  if (item.price_ngn != null) return '₦' + Number(item.price_ngn).toLocaleString();
  return '—';
}

function stockLabel(a) {
  return { plenty: 'In stock', few: 'Few left', out: 'Out of stock' }[a] ?? 'Unknown';
}

function nafdacLabel(s) {
  return {
    registered: 'Registered',
    not_found: 'Not found',
    ambiguous: 'Ambiguous',
    expired: 'Expired',
    checking: 'Checking…',
  }[s] ?? 'Not checked';
}

function formatAge(iso) {
  if (!iso) return '—';
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function esc(s) {
  if (typeof s !== 'string') return String(s ?? '');
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
