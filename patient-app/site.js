if (typeof window !== 'undefined') {
  const { boot } = await import('./runtime/index.js');
  const result = await boot('#agent-app', {
    originUrl: new URL('./', import.meta.url).href,
    sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href
  });
  result.engine.onActionConfirm = async () => true;
}
