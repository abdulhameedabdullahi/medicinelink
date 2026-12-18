import { requestConsent } from './js/consent.js';
import { byokBootOptions } from './js/settings.js';

if (typeof window !== 'undefined') {
  const { boot } = await import('./runtime/index.js');
  const result = await boot('#agent-app', {
    originUrl: new URL('./', import.meta.url).href,
    sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
    ...byokBootOptions(),
  });
  // A saved or deleted key takes effect on a fresh engine.
  document.addEventListener('settings-changed', () => location.reload());
  result.engine.onActionConfirm = async () => true;
  result.engine.onConsent = async (info) => requestConsent(info.peerOrigin, info.peerLabel);
}
