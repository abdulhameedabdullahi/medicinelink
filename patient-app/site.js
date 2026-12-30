import { requestConsent } from './js/consent.js';
import { byokBootOptions } from './js/judge-key.js';
import { quietChat } from './brand/quiet-chat.js';
import { actionWindowPrompt } from './js/hold.js';
import { paceModelCalls } from './js/pace.js';

if (typeof window !== 'undefined') {
  quietChat(document);
  // Space out model calls so a search stays under free tiers' per-minute token limits.
  paceModelCalls(window);
  const { boot } = await import('./runtime/index.js');
  const { reviewActions, setActionWindowPrompt } = await import('./runtime/action-transport.js');
  const result = await boot('#agent-app', {
    originUrl: new URL('./', import.meta.url).href,
    sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
    // Empty unless a judge saved their own key on judges.html.
    ...byokBootOptions(),
  });
  // A write on this page is always shown to the visitor first (the runtime's own review).
  result.engine.onActionConfirm = (items) => reviewActions(items, 'Check before sending');
  // A partner pharmacy's write (the hold request) runs in that pharmacy's own window.
  // Before it opens, say so in plain words; the window itself then asks to confirm.
  setActionWindowPrompt(actionWindowPrompt);
  // The runtime wants "allow" | "always" | "decline"; anything else counts as "decline".
  result.engine.onConsent = async (info) =>
    (await requestConsent(info.peerOrigin, info.peerLabel, info.requestText)) ? 'allow' : 'decline';
}
