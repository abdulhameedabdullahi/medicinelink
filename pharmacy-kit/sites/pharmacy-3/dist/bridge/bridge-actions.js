// Shares this pharmacy's actions with the MedicineLink patient app via the action bridge.
// Runs on this site's origin: in a hidden frame for reads, and in this site's own popup
// window for the hold request, where the runtime asks the visitor to confirm first.
import { HOLD_DESCRIPTION, HOLD_SCHEMA, HOLD_SLY_DATA, dressPopup, makeRequestHold } from '../js/hold.js';

const BASE = new URL('../', import.meta.url);
// The live patient app and the local dev server. Nothing else may call these.
const CALLERS = ['https://medicinelink.netlify.app', 'http://localhost:8000'];

let stockCache = null;
let profileCache = null;

async function loadStock() {
  if (!stockCache) {
    const r = await fetch(new URL('stock.json', BASE));
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    stockCache = await r.json();
  }
  return stockCache;
}

async function loadProfile() {
  if (!profileCache) {
    const r = await fetch(new URL('profile.json', BASE));
    if (!r.ok) throw new Error(`profile.json returned ${r.status}`);
    profileCache = await r.json();
  }
  return profileCache;
}

function searchItems(items, medicine, strength, form) {
  const q = medicine.toLowerCase();
  let result = items.filter(item => item.medicine_name.toLowerCase().includes(q));
  if (strength) {
    const sq = strength.toLowerCase().replace(/\s/g, '');
    const withS = result.filter(i => i.strength?.toLowerCase().replace(/\s/g, '').includes(sq));
    if (withS.length) result = withS;
  }
  if (form) {
    const fq = form.toLowerCase();
    const withF = result.filter(i => i.form?.toLowerCase() === fq);
    if (withF.length) result = withF;
  }
  return result;
}

export function registerActions(actions) {
  dressPopup(BASE);

  actions.register({
    name: 'get_stock',
    description: 'Look up medicine stock, availability and price at this pharmacy. Sample data only.',
    effect: 'read',
    availability: 'bridge',
    callerOrigins: CALLERS,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        medicine: { type: 'string', maxLength: 100, description: 'Medicine name' },
        strength: { type: 'string', maxLength: 40, description: 'Strength filter' },
        form: { type: 'string', maxLength: 40, description: 'Form filter' },
      },
      required: ['medicine'],
    },
    execute: async ({ medicine, strength, form }) => {
      const stock = await loadStock();
      const items = searchItems(stock.items, medicine, strength, form);
      return {
        found: items.length > 0,
        items,
        pharmacy_id: stock.pharmacy_id,
        last_updated: stock.last_updated,
        note: 'Sample data only.',
      };
    },
  });

  actions.register({
    name: 'get_store_info',
    description: "Returns this pharmacy's address, opening hours, phone and contact details.",
    effect: 'read',
    availability: 'bridge',
    callerOrigins: CALLERS,
    inputSchema: { type: 'object', additionalProperties: false, properties: {} },
    execute: async () => {
      const p = await loadProfile();
      return { name: p.name, address: p.address, phone: p.phone, whatsapp: p.whatsapp, hours: p.hours, demo: p.demo };
    },
  });

  actions.register({
    name: 'request_hold',
    description: HOLD_DESCRIPTION,
    effect: 'irreversible',
    availability: 'bridge',
    callerOrigins: CALLERS,
    timeoutMs: 30000,
    inputSchema: HOLD_SCHEMA,
    slyData: HOLD_SLY_DATA,
    execute: makeRequestHold(BASE),
  });
}
