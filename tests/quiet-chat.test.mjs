import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTechnicalWarning } from '../shared/brand/quiet-chat.js';
import fs from 'node:fs';

test('plumbing warnings are caught with or without the upstream emoji', () => {
  assert.equal(isTechnicalWarning('⚠️ The router answered HTTP 429'), true);
  assert.equal(isTechnicalWarning('The AI provider key is missing', true), true);
  assert.equal(isTechnicalWarning('Fatima\'s Chemist has Amlodipine 5 mg', true), false);
  assert.equal(isTechnicalWarning('The router answered HTTP 429', false), false);
});

test('the runtime marks every warning bubble with the warn class (no emoji)', () => {
  const ui = fs.readFileSync(new URL('../patient-app/runtime/ui.js', import.meta.url), 'utf8');
  assert.equal(/addBubble\(msgs, "bot", (err\.message|`\$\{message\}`|message)\)/.test(ui), false);
  assert.ok((ui.match(/"bot warn"/g) || []).length >= 4);
});
