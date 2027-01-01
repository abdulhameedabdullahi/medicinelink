// Boots the agent runtime for this pharmacy's chat. The runtime's own panel stays hidden;
// js/chat.js is the chat people see. A hold request is shown to the visitor to confirm
// before it is sent (the runtime's review dialog).
if (typeof window !== 'undefined') {
  const status = document.querySelector('#assistant-status');
  try {
    const { quietChat } = await import('./brand/quiet-chat.js');
    quietChat(document);
    // A model call that never answers must not hold the reply forever.
    const { limitModelCalls } = await import('./brand/model-timeout.js');
    limitModelCalls(window);
    const { boot } = await import('./runtime/index.js');
    const { reviewActions } = await import('./runtime/action-transport.js');
    const result = await boot('#agent-app', {
      originUrl: new URL('./', import.meta.url).href,
      sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href,
    });
    result.engine.onActionConfirm = (items) => reviewActions(items, 'Check before sending');
    if (status) status.textContent = '';
  } catch (error) {
    if (status) status.textContent = 'The assistant could not start. You can still browse the stock list below.';
    console.error('Pharmacy assistant startup failed', error);
  }
}
