// Boots the agent runtime for the registration checker.
if (typeof window !== 'undefined') {
  const status = document.querySelector('#assistant-status');
  try {
    const { quietChat } = await import('./brand/quiet-chat.js');
    quietChat(document);
    // A model call that never answers must not hold the reply forever.
    const { limitModelCalls } = await import('./brand/model-timeout.js');
    limitModelCalls(window);
    const { boot } = await import('./runtime/index.js');
    await boot('#agent-app', {
      originUrl: new URL('./', import.meta.url).href,
      sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
    });
    if (status) status.textContent = 'Registration checker connected.';
  } catch (error) {
    if (status) status.textContent = 'Checker could not load.';
    console.error('Registration checker startup failed', error);
  }
}
