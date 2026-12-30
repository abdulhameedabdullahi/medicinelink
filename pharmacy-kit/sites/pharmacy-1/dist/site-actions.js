// Registers the pharmacy's read actions on its own page (js/stock-actions.js). The hold
// request is shared with MedicineLink only (bridge/bridge-actions.js): it needs the first
// name the visitor typed in MedicineLink's form, passed as private context.
import { readActions } from './js/stock-actions.js';

export function registerActions(actions) {
  for (const action of readActions(new URL('./', import.meta.url))) actions.register(action);
}
