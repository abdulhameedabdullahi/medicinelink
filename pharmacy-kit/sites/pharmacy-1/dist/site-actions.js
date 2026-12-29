// Registers pharmacy stock and store info actions with the runtime.
// get_stock reads stock.json (sample data). Never invents data.
// request_hold is shared with MedicineLink only (bridge/bridge-actions.js): it needs the
// first name the visitor typed in MedicineLink's form, passed as private context.

let stockCache = null;
let profileCache = null;

async function loadStock() {
  if (!stockCache) {
    const r = await fetch(new URL('./stock.json', import.meta.url));
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    stockCache = await r.json();
  }
  return stockCache;
}

async function loadProfile() {
  if (!profileCache) {
    const r = await fetch(new URL('./profile.json', import.meta.url));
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
  actions.register({
    name: 'get_stock',
    description: 'Look up medicine stock, availability and price at this pharmacy. Returns matched items with availability band (plenty/few/out), price in NGN and prescription status. Source: sample data.',
    effect: 'read',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        medicine: { type: 'string', description: 'Medicine name to search for, e.g. "Paracetamol"' },
        strength: { type: 'string', description: 'Strength filter, e.g. "500 mg"' },
        form: { type: 'string', description: 'Form filter, e.g. "tablet" or "capsule"' },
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
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
    execute: async () => {
      const p = await loadProfile();
      return { name: p.name, address: p.address, phone: p.phone, whatsapp: p.whatsapp, hours: p.hours, demo: p.demo };
    },
  });

}
