if (typeof window !== 'undefined') {
  const { boot } = await import('./runtime/index.js');
  await boot('#agent-app', {
    originUrl: new URL('./', import.meta.url).href,
    sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', import.meta.url).href
  });
}
