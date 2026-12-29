// The hold request action, shared by site-actions.js (this site's own chat) and
// bridge/bridge-actions.js (MedicineLink calling this pharmacy). It runs on this
// pharmacy's own origin, after the runtime has shown the visitor what will be sent.
//
// It checks the item against this pharmacy's own stock file, then files the request
// with the MedicineLink worker. It never invents a value: every field comes from the
// visitor's request, and the result says plainly that the pharmacist has not answered yet.

let stockCache = null;
let profileCache = null;
let configCache = null;

async function loadJson(name, base) {
  const r = await fetch(new URL(name, base), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${name} returned ${r.status}`);
  return r.json();
}

export const HOLD_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    item: { type: 'string', minLength: 2, maxLength: 120, description: 'The medicine exactly as this pharmacy lists it, with strength and form, e.g. "Amlodipine 5 mg tablet".' },
    quantity: { type: 'integer', minimum: 1, maximum: 20, description: 'Number of packs.' },
    pick_up_by: { type: 'string', minLength: 16, maxLength: 40, description: 'When the visitor will pick it up: an ISO 8601 date-time with offset, e.g. 2026-12-29T18:00:00+01:00, exactly as given.' },
  },
  required: ['item', 'quantity', 'pick_up_by'],
};

// The visitor's first name and optional WhatsApp number are private context (sly_data):
// they come from the MedicineLink form, outside every model prompt and tool argument.
export const HOLD_SLY_DATA = { reads: ['hold_first_name', 'hold_whatsapp'] };

export const HOLD_DESCRIPTION =
  'Ask this pharmacy to hold one medicine for the visitor until their pick-up time. ' +
  'The pharmacist answers Yes or No on their Requests screen; nothing is held, paid or ' +
  'reserved until they say Yes. Sends only: item, quantity, pick-up time, and the first name ' +
  '(and WhatsApp number, if given) typed in the MedicineLink form. Deleted after 24 hours. Sample data.';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9.%]+/g, ' ').trim();

/** The stock item a requested name points at: name, strength and form must all appear. */
export function matchItem(items, requested) {
  const q = ` ${norm(requested)} `;
  const hasStrength = (i) => {
    if (!i.strength) return true;
    const s = norm(i.strength).split(' ').map((p) => p.replace(/\./g, '\\.')).join('\\s*');
    return new RegExp(`(?:^|[^0-9.])${s}(?![0-9])`).test(q);
  };
  const pool = items.filter((i) => norm(i.medicine_name) && q.includes(` ${norm(i.medicine_name)} `) && hasStrength(i));
  if (pool.length <= 1) return pool[0] || null;
  const byForm = pool.filter((i) => i.form && q.includes(` ${norm(i.form)}`));
  const narrowed = byForm.length ? byForm : pool;
  const byBrand = narrowed.filter((i) => i.brand && q.includes(` ${norm(i.brand)} `));
  return byBrand[0] || narrowed.find((i) => !i.brand) || narrowed[0];
}

export const itemLabel = (i) => [i.medicine_name, i.brand ? `(${i.brand})` : '', i.strength, i.form].filter(Boolean).join(' ');

export function makeRequestHold(base) {
  return async ({ item, quantity, pick_up_by }, context = {}) => {
    const first_name = context.slyData?.hold_first_name;
    const whatsapp = context.slyData?.hold_whatsapp;
    stockCache ||= await loadJson('stock.json', base);
    profileCache ||= await loadJson('profile.json', base);
    configCache ||= await loadJson('config.json', base);
    if (typeof first_name !== 'string' || !first_name.trim()) {
      return { ok: false, reason: 'No first name came with this request. Use the Ask to hold form in MedicineLink. Nothing was sent.' };
    }
    const match = matchItem(stockCache.items || [], item);
    if (!match) {
      return { ok: false, reason: `${profileCache.name} does not list "${item}". Nothing was sent.` };
    }
    if (match.availability === 'out') {
      return { ok: false, reason: `${profileCache.name} has no ${itemLabel(match)} in stock today. Nothing was sent.` };
    }
    const when = Date.parse(pick_up_by);
    if (!Number.isFinite(when)) return { ok: false, reason: 'The pick-up time is not a date and time. Nothing was sent.' };
    let res;
    try {
      res = await fetch(`${configCache.holds_api}/holds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({
          pharmacy_id: stockCache.pharmacy_id,
          item: itemLabel(match),
          quantity,
          first_name,
          pick_up_by: new Date(when).toISOString(),
          ...(whatsapp ? { whatsapp } : {}),
        }),
      });
    } catch {
      // The request may or may not have arrived. Never retry on our own.
      throw new Error('Could not reach the hold service; outcome unknown. Do not send it again; check the pharmacy\'s Requests screen or call them.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, reason: `${data.message || `The hold service answered ${res.status}`}. Nothing was held.` };
    }
    // hold_id first: the caller's trace keeps only the start of a result.
    return {
      hold_id: data.hold_id,
      ok: true,
      status: 'pending',
      pharmacy_id: data.pharmacy_id,
      pharmacy_name: profileCache.name,
      item: data.item,
      quantity: data.quantity,
      pick_up_by: data.pick_up_by,
      note: `Sent. ${profileCache.name} has NOT confirmed yet: the pharmacist will answer Yes or No. Sample data.`,
    };
  };
}

/** In the bridge's own popup window, say whose site this is before the runtime's dialog. */
export function dressPopup(base) {
  if (typeof window === 'undefined' || !window.opener || window.top !== window) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('brand/fonts/fonts.css', base).href;
  document.head.append(link);
  const style = document.createElement('style');
  style.textContent = `
    body { font: 16px/1.5 'Public Sans', system-ui, sans-serif; background: #EEF2EA; color: #14251B; margin: 0; padding: 20px; }
    .ml-popup-head { max-width: 640px; margin: 0 auto 12px; }
    .ml-popup-head h1 { font: 700 20px/1.3 'Plus Jakarta Sans', system-ui, sans-serif; margin: 0 0 4px; }
    .ml-popup-head p { margin: 0; color: #46584C; font-size: 14px; }
    dialog { border: 1px solid #C9D3C4 !important; border-radius: 16px !important; background: #fff; color: #14251B; }
    dialog h2 { font: 700 18px/1.3 'Plus Jakarta Sans', system-ui, sans-serif; margin-top: 0; }
    dialog pre { background: #F4F7F2; border-radius: 10px; padding: 12px; font-size: 13px; }
    dialog button { font: 600 16px 'Public Sans', system-ui, sans-serif; padding: 12px 18px; border-radius: 999px; border: 1px solid #177A3E; margin: 8px 8px 0 0; cursor: pointer; }
    dialog button:first-of-type { background: #177A3E; color: #fff; }
    dialog button:last-of-type { background: #fff; color: #177A3E; }`;
  document.head.append(style);
  const head = document.createElement('div');
  head.className = 'ml-popup-head';
  head.innerHTML = '<h1></h1><p>This window is the pharmacy\'s own site. Check the request below, then confirm. Sample data.</p>';
  fetch(new URL('profile.json', base)).then((r) => r.json()).then((p) => {
    head.querySelector('h1').textContent = `${p.name} — confirm your hold request`;
  }).catch(() => { head.querySelector('h1').textContent = 'Confirm your hold request'; });
  document.body.prepend(head);
}
