// Registers the check_registrations action with the runtime.
// Reads the NAFDAC register snapshot (sample data). Never invents a status.
import { checkNumbers } from '../js/lookup.js';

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
    description: 'Look up up to 10 NAFDAC numbers in the register snapshot. Returns one status per valid number. Sample data.',
    effect: 'read',
    availability: 'bridge',
    // Reads of public data only. The live patient app, and the local dev server.
    callerOrigins: ['https://medicinelink.netlify.app', 'http://localhost:8000'],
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
}
