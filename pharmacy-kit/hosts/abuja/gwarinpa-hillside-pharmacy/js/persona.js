// "View as: Patient | Pharmacist" on this pharmacy's site. The choice is remembered on
// this site (localStorage), and a one-line hint shows on the first visit only.
const KEY = 'ml_view';
const HINT = 'ml_view_hint_seen';
const page = document.body.dataset.view || 'patient';
try { localStorage.setItem(KEY, page); } catch {}

const hint = document.getElementById('viewas-hint');
let seen = false;
try { seen = localStorage.getItem(HINT) === '1'; } catch {}
if (hint && !seen) {
  hint.hidden = false;
  document.getElementById('viewas-hint-close')?.addEventListener('click', () => {
    hint.hidden = true;
    try { localStorage.setItem(HINT, '1'); } catch {}
  });
}

// Locally, MedicineLink is http://localhost:8000.
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  document.querySelectorAll('[data-site-link="patient"]').forEach((a) => { a.href = 'http://localhost:8000/'; });
}
