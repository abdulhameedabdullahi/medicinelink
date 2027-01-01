// Shares this pharmacy's actions with the MedicineLink patient app via the action bridge.
// Runs on this site's origin: in a hidden frame for reads, and in this site's own popup
// window for the hold request, where the runtime asks the visitor to confirm first.
import { HOLD_DESCRIPTION, HOLD_SCHEMA, HOLD_SLY_DATA, dressPopup, makeRequestHold } from '../js/hold.js';
import { readActions } from '../js/stock-actions.js';

const BASE = new URL('../', import.meta.url);
// The live patient app and the local dev server. Nothing else may call these.
const CALLERS = ['https://medicinelink.netlify.app', 'http://localhost:8000'];

export function registerActions(actions) {
  dressPopup(BASE);

  for (const action of readActions(BASE, { availability: 'bridge', callerOrigins: CALLERS })) actions.register(action);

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
