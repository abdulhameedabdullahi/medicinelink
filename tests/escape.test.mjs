// Every value written into the trace is escaped, strings or not (an Error or array from a
// remote network must not reach innerHTML raw). The checker and AgentLens use the same rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { esc } from '../patient-app/js/trace.js';

test('trace esc escapes non-strings too', () => {
  assert.equal(esc({ toString: () => '<img src=x onerror=alert(1)>' }), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(esc(new Error('<b>x</b>')), 'Error: &lt;b&gt;x&lt;/b&gt;');
  assert.equal(esc(['"q"', "'a'"]), '&quot;q&quot;,&#39;a&#39;');
  assert.equal(esc(null), '');
  assert.equal(esc(42), '42');
});

test('the checker and AgentLens escape helpers no longer pass non-strings through raw', () => {
  for (const f of ['checker/js/app.js', 'agentlens/web/js/app.js', 'patient-app/js/trace.js']) {
    const s = fs.readFileSync(f, 'utf8');
    assert.ok(!/typeof s !== 'string'\) return String\(s/.test(s), `${f}: old helper`);
    assert.match(s, /return String\(s \?\? ''\)\s*\n\s*\.replace\(\/&\/g/, `${f}: escapes every value`);
  }
});
