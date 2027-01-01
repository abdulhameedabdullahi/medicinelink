// MedicineLink: every demo pharmacy's name is shown with "(demo)" after it.
// Some sample names could belong to real shops, so a visitor must always see that these
// are samples. Pages the build writes already carry the label; this script adds it to
// names rendered later (result cards, hold status, chat replies, the trace), as quiet
// muted text on the same line. It only changes what is shown: model prompts and data
// keep the plain name, so no extra tokens.
// Source: shared/brand/demo-label.js (copied to every site by scripts/copy-brand.mjs).

import { DEMO_NAMES } from './demo-names.js';

export const DEMO_LABEL = '(demo)';
export const DEMO_CLASS = 'ml-demo-tag';

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]");

/** A regex that finds any of the names (longest first), apostrophes straight or curly. */
export function namePattern(names = DEMO_NAMES) {
  const list = [...new Set(names)].filter(Boolean).sort((a, b) => b.length - a.length).map(escapeRe);
  return list.length ? new RegExp(`(${list.join('|')})`, 'g') : null;
}

const LABELLED_AFTER = /^\s*\(demo\)/i;

/** Plain-text version: "(demo)" after every name that lacks it. For titles, attributes, options. */
export function labelText(text, names = DEMO_NAMES) {
  const re = namePattern(names);
  if (!re || !text) return text;
  return String(text).replace(re, (m, _g, offset, whole) => (LABELLED_AFTER.test(whole.slice(offset + m.length)) ? m : `${m} ${DEMO_LABEL}`));
}

/** Names in visible text that are NOT followed by "(demo)" (used by the tests). */
export function unlabelledNames(text, names = DEMO_NAMES) {
  const re = namePattern(names);
  const out = [];
  if (!re) return out;
  for (const m of String(text).matchAll(re)) {
    if (!LABELLED_AFTER.test(text.slice(m.index + m[0].length))) out.push(m[0]);
  }
  return out;
}

const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'TITLE', 'SVG']);
const PLAIN = new Set(['OPTION']); // cannot hold a span: plain text instead

function followedByLabel(node) {
  let next = node.nextSibling;
  while (next && next.nodeType === 3 && !next.nodeValue.trim()) next = next.nextSibling;
  if (!next) return false;
  if (next.nodeType === 1) return next.classList?.contains(DEMO_CLASS) || LABELLED_AFTER.test(next.textContent || '');
  return next.nodeType === 3 && LABELLED_AFTER.test(next.nodeValue);
}

function labelTextNode(node, re, doc) {
  const parent = node.parentNode;
  if (!parent || parent.nodeType !== 1) return;
  if (SKIP.has(parent.nodeName.toUpperCase()) || parent.closest?.(`.${DEMO_CLASS}, [data-no-demo-label], [contenteditable="true"]`)) return;
  const text = node.nodeValue;
  re.lastIndex = 0;
  if (!re.test(text)) return;
  if (PLAIN.has(parent.nodeName.toUpperCase())) {
    const next = labelText(text);
    if (next !== text) node.nodeValue = next;
    return;
  }
  re.lastIndex = 0;
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    const end = m.index + m[0].length;
    const rest = text.slice(end);
    const labelled = LABELLED_AFTER.test(rest) || (rest.trim() === '' && followedByLabel(node));
    if (labelled) continue;
    parts.push(doc.createTextNode(text.slice(last, end)));
    const tag = doc.createElement('span');
    tag.className = DEMO_CLASS;
    tag.textContent = ` ${DEMO_LABEL}`;
    parts.push(tag);
    last = end;
  }
  if (!parts.length) return;
  parts.push(doc.createTextNode(text.slice(last)));
  const frag = doc.createDocumentFragment();
  for (const p of parts) frag.appendChild(p);
  parent.replaceChild(frag, node);
}

function labelTree(root, re, doc) {
  if (!root) return;
  if (root.nodeType === 3) { labelTextNode(root, re, doc); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);
  for (const n of nodes) labelTextNode(n, re, doc);
}

/** Label names under root now and whenever text is added or changed. */
export function markDemoNames(root = document.body, names = DEMO_NAMES) {
  const re = namePattern(names);
  if (!re || !root) return null;
  const doc = root.ownerDocument || root;
  labelTree(root, re, doc);
  if (doc.title) { const t = labelText(doc.title, names); if (t !== doc.title) doc.title = t; }
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') labelTextNode(r.target, re, doc);
      else for (const n of r.addedNodes) labelTree(n, re, doc);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  // Pages set document.title in code too (a dashboard's count of new requests).
  if (doc.head) {
    const relabel = () => { const t = labelText(doc.title, names); if (t !== doc.title) doc.title = t; };
    new MutationObserver(relabel).observe(doc.head, { childList: true, subtree: true, characterData: true });
  }
  return observer;
}

if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  const start = () => markDemoNames(document.body);
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
}
