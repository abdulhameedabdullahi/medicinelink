// MedicineLink: keep model plumbing out of the visitor's chat.
// The runtime (copied from agentic-web, with small patches marked "MedicineLink patch") reports
// connection problems as bot bubbles that name the AI router, provider, model or key. Upstream starts them with
// "⚠️"; our runtime copy drops the emoji (brand rule) and gives them the class "warn". Visitors cannot act
// on those, so each one becomes the same plain message the router sends when busy.
// Source: shared/brand/quiet-chat.js (copied to every site by scripts/copy-brand.mjs).

export const BUSY_MESSAGE = 'MedicineLink is very busy right now. Please try again in a few minutes.';

const TECHNICAL = /\b(api|key|keys|router|provider|model|models|llm|openrouter|otari|cors|http\s?\d{3}|token|tokens|quota|billing|credits?)\b/i;

/** True for a runtime warning bubble that talks about plumbing. */
export function isTechnicalWarning(text, flagged = false) {
  const t = String(text || '').trim();
  return (flagged || t.startsWith('⚠')) && TECHNICAL.test(t);
}

/** Rewrite such bubbles in the chat under root, now and as they are added. */
export function quietChat(root = document) {
  const fix = (el) => {
    if (el.nodeType === 1 && el.classList.contains('ns-msg') && el.classList.contains('bot')
        && isTechnicalWarning(el.textContent, el.classList.contains('warn'))) {
      el.textContent = BUSY_MESSAGE;
      el.dataset.quiet = 'busy';
    }
  };
  const scan = () => root.querySelectorAll?.('#ns-msgs .ns-msg.bot').forEach(fix);
  scan();
  const target = root.querySelector?.('#agent-app') || root.body || root;
  new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) fix(n);
      const t = r.target;
      if (t) fix(t.nodeType === 3 ? t.parentElement : t);
    }
  }).observe(target, { childList: true, subtree: true, characterData: true });
}
