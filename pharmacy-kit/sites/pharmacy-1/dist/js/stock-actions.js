// The pharmacy's read actions, shared by its own page (site-actions.js) and the bridge
// MedicineLink calls (bridge/bridge-actions.js), so both answer exactly the same.
//
// get_stock answers small: the matching items with only the fields a search shows, plus
// the pharmacy's exact name and contact details, so one call answers a search. Every
// value comes from stock.json and profile.json; nothing is invented.

const ITEM_FIELDS = ['medicine_name', 'brand', 'strength', 'form', 'availability', 'price_ngn', 'prescription_only', 'nafdac_number'];
const MAX_ITEMS = 5;

/** Items whose name contains `medicine`, narrowed by strength and form when those match. */
export function searchItems(items, medicine, strength, form) {
  const q = String(medicine || '').toLowerCase().trim();
  let result = items.filter((item) => item.medicine_name.toLowerCase().includes(q) || (q.includes(item.medicine_name.toLowerCase()) && q.length > 0));
  if (strength) {
    const sq = strength.toLowerCase().replace(/\s/g, '');
    const withS = result.filter((i) => i.strength?.toLowerCase().replace(/\s/g, '').includes(sq));
    if (withS.length) result = withS;
  }
  if (form) {
    const fq = form.toLowerCase().replace(/s$/, '');
    const withF = result.filter((i) => i.form?.toLowerCase() === fq);
    if (withF.length) result = withF;
  }
  return result;
}

/** The compact get_stock answer. */
export function stockAnswer(stock, profile, { medicine, strength, form }) {
  const items = searchItems(stock.items || [], medicine, strength, form).slice(0, MAX_ITEMS).map((item) => {
    const out = {};
    for (const k of ITEM_FIELDS) if (item[k] !== undefined && item[k] !== null && item[k] !== '') out[k] = item[k];
    if (item.price_policy === 'hidden') delete out.price_ngn;
    return out;
  });
  const answer = { pharmacy: profile?.name, found: items.length > 0, items, last_updated: stock.last_updated };
  for (const k of ['address', 'phone', 'whatsapp']) if (profile?.[k]) answer[k] = profile[k];
  return answer;
}

/** get_stock and get_store_info for `base` (the site's root URL). */
export function readActions(base, policy = {}) {
  let stockCache = null;
  let profileCache = null;
  const load = async (file) => {
    const r = await fetch(new URL(file, base));
    if (!r.ok) throw new Error(`${file} returned ${r.status}`);
    return r.json();
  };
  const stock = async () => (stockCache ||= await load('stock.json'));
  const profile = async () => (profileCache ||= await load('profile.json'));

  return [
    {
      name: 'get_stock',
      description: 'Stock, price and contact details for a medicine at this pharmacy. Sample data.',
      effect: 'read',
      ...policy,
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          medicine: { type: 'string', maxLength: 100, description: 'Medicine name, e.g. "Amlodipine"' },
          strength: { type: 'string', maxLength: 40, description: 'e.g. "5 mg"' },
          form: { type: 'string', maxLength: 40, description: 'e.g. "tablet"' },
        },
        required: ['medicine'],
      },
      execute: async (args) => stockAnswer(await stock(), await profile(), args),
    },
    {
      name: 'get_store_info',
      description: "This pharmacy's address, opening hours, phone and WhatsApp.",
      effect: 'read',
      ...policy,
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      execute: async () => {
        const p = await profile();
        return { name: p.name, address: p.address, phone: p.phone, whatsapp: p.whatsapp, hours: p.hours, demo: p.demo };
      },
    },
  ];
}
