// Links on this page name the live sites. Run locally (npm run dev:all), each live site
// is served on its own port, so point the links there instead.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  const PORTS = { patient: 8000, abuja: 8011, kano: 8012, kaduna: 8013, lagos: 8014 };
  document.querySelectorAll('[data-site-link]').forEach((a) => {
    const port = PORTS[a.dataset.siteLink];
    if (port) a.href = `http://localhost:${port}${a.dataset.path || '/'}`;
  });
}
