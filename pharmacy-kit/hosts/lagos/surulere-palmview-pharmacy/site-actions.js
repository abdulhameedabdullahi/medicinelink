// Registers this pharmacy's actions on its own page: the read actions (js/stock-actions.js)
// and the hold request (js/hold.js), which the runtime confirms with the visitor first.
// Each result is also reported to the page's chat (js/chat.js) as an `ml-tool-result`
// event, so stock shows as cards built from the tool's own data, never as raw text.
import { readActions } from './js/stock-actions.js';
import { HOLD_DESCRIPTION, HOLD_SCHEMA, HOLD_SLY_DATA, makeRequestHold } from './js/hold.js';

const BASE = new URL('./', import.meta.url);

function reporting(action) {
  return {
    ...action,
    execute: async (args, context) => {
      const result = await action.execute(args, context);
      if (typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent('ml-tool-result', { detail: { name: action.name, args, result } }));
      }
      return result;
    },
  };
}

export function registerActions(actions) {
  for (const action of readActions(BASE)) actions.register(reporting(action));
  actions.register(reporting({
    name: 'request_hold',
    description: HOLD_DESCRIPTION,
    effect: 'irreversible',
    timeoutMs: 30000,
    inputSchema: HOLD_SCHEMA,
    slyData: HOLD_SLY_DATA,
    execute: makeRequestHold(BASE),
  }));
}
