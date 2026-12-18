// Shares pharmacy stock reads with the MedicineLink patient app via the action bridge.
// Runs in a hidden iframe on this site's origin when a partner site calls this network.

let stockCache = null;

async function loadStock() {
  if (!stockCache) {
    const r = await fetch(new URL('../stock.json', import.meta.url));
    if (!r.ok) throw new Error(`stock.json returned ${r.status}`);
    stockCache = await r.json();
  }
  return stockCache;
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
    description: 'Look up medicine stock, availability and price at this pharmacy. Sample data only.',
    effect: 'read',
    availability: 'bridge',
    // Reads of public data only. The live patient app, and the local dev server.
    callerOrigins: ['https://medicinelink.netlify.app', 'http://localhost:8000'],
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        medicine: { type: 'string', description: 'Medicine name' },
        strength: { type: 'string', description: 'Strength filter' },
        form: { type: 'string', description: 'Form filter' },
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
}
