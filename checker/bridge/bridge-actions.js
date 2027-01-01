// Registers the check_registrations action with the runtime.
// Reads the NAFDAC register snapshot (sample data). Never invents a status.
import { checkNumbers, findProducts } from '../js/lookup.js';

let registerCache = null;

async function loadRegister() {
  if (!registerCache) {
    const r = await fetch(new URL('../data/register.json', import.meta.url));
    if (!r.ok) throw new Error(`register.json returned ${r.status}`);
    registerCache = await r.json();
  }
  return registerCache;
}

export function registerActions(actions) {
  actions.register({
    name: 'check_registrations',
    description: 'Look up to 10 NAFDAC numbers in a snapshot of the NAFDAC public register (16 July 2026). Returns one status per valid number: registered, expired, ambiguous or not_found.',
    effect: 'read',
    availability: 'bridge',
    // Public register facts only, as the page shows them: shared with every site
    // (agentic-web linking guide: a read of public facts may use "*").
    callerOrigins: ['*'],
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        nafdac_numbers: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 64 } },
      },
      required: ['nafdac_numbers'],
    },
    execute: async ({ nafdac_numbers }) => checkNumbers(await loadRegister(), nafdac_numbers),
  });
  actions.register({
    name: 'find_product',
    description: 'Find one product in a snapshot of the NAFDAC public register (16 July 2026) by NAFDAC number or by name, e.g. "Amlodipine" with strength "5 mg". Returns up to 5 matches with registration number, product name, strength, form, holder and status, and how many matched. No medical advice.',
    effect: 'read',
    availability: 'bridge',
    callerOrigins: ['*'],
    timeoutMs: 5000,
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: { type: 'string', maxLength: 100, description: 'A NAFDAC number such as "A11-0554", or a product or medicine name such as "Amlodipine".' },
        strength: { type: 'string', maxLength: 40, description: 'Optional, for a name: e.g. "5 mg".' },
      },
      required: ['query'],
    },
    execute: async (args) => findProducts(await loadRegister(), args),
  });
}
