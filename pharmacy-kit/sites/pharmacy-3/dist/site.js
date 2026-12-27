// Boots the agent runtime for the pharmacy assistant chat.
if (typeof window !== 'undefined') {
  const status = document.querySelector('#assistant-status');
  try {
    const { quietChat } = await import('./brand/quiet-chat.js');
    quietChat(document);
    const { boot } = await import('./runtime/index.js');
    await boot('#agent-app', {
      originUrl: new URL('./', import.meta.url).href,
      sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
    });
    if (status) status.textContent = 'Pharmacy assistant connected.';
  } catch (error) {
    if (status) status.textContent = 'Assistant could not load.';
    console.error('Pharmacy assistant startup failed', error);
  }
}
