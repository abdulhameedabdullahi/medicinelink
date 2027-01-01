// Shares this pharmacy's actions with the MedicineLink patient app via the action bridge.
// Runs on this site's origin: in a hidden frame for reads, and in this site's own popup
// window for the hold request, where the runtime asks the visitor to confirm first.
import { HOLD_DESCRIPTION, HOLD_SCHEMA, HOLD_SLY_DATA, dressPopup, makeRequestHold } from '../js/hold.js';
import { readActions } from '../js/stock-actions.js';

const BASE = new URL('../', import.meta.url);
// The hold request (a write) is shared only with the live patient app and the local dev
// server. Never "*" for a write (agentic-web linking guide).
const CALLERS = ['https://medicinelink.netlify.app', 'http://localhost:8000'];
// The reads return only what this pharmacy's public page already shows (stock as it chose
// to publish it, hours, demo contact details), so any site may call them. No hold, no
// visitor's details and no PIN is ever part of a read.
const READ_CALLERS = ['*'];

export function registerActions(actions) {
  dressPopup(BASE);

  for (const action of readActions(BASE, { availability: 'bridge', callerOrigins: READ_CALLERS })) actions.register(action);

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
