import { requestConsent } from './js/consent.js';
import { byokBootOptions } from './js/judge-key.js';
import { quietChat } from './brand/quiet-chat.js';

if (typeof window !== 'undefined') {
  quietChat(document);
  const { boot } = await import('./runtime/index.js');
  const result = await boot('#agent-app', {
    originUrl: new URL('./', import.meta.url).href,
    sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
    // Empty unless a judge saved their own key on judges.html.
    ...byokBootOptions(),
  });
  result.engine.onActionConfirm = async () => true;
  // The runtime wants "allow" | "always" | "decline"; anything else counts as "decline".
  result.engine.onConsent = async (info) =>
    (await requestConsent(info.peerOrigin, info.peerLabel)) ? 'allow' : 'decline';
}
