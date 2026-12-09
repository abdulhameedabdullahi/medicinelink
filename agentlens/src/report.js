/**
 * Formats AgentLens check results into a human-readable report.
 */

const ICONS = { pass: '✓', warn: '⚠', fail: '✗' };
const COLORS = { pass: '\x1b[32m', warn: '\x1b[33m', fail: '\x1b[31m', reset: '\x1b[0m' };

export function formatReport(url, results, { color = true, json = false } = {}) {
  if (json) return JSON.stringify({ url, results, summary: summarize(results) }, null, 2);

  const lines = [];
  const c = color ? COLORS : { pass: '', warn: '', fail: '', reset: '' };

  lines.push(`\nAgentLens report for ${url}`);
  lines.push('─'.repeat(60));

  for (const status of ['fail', 'warn', 'pass']) {
    const group = results.filter(r => r.status === status);
    if (!group.length) continue;

    lines.push(`\n${c[status]}${statusLabel(status)} (${group.length})${c.reset}`);
    for (const r of group) {
      lines.push(`  ${c[status]}${ICONS[status]}${c.reset} [${r.id}] ${r.message}`);
      if (r.file) lines.push(`    file: ${r.file}${r.field ? ' → ' + r.field : ''}`);
      if (r.fix)  lines.push(`    fix:  ${r.fix}`);
    }
  }

  const { fail, warn, pass } = summarize(results);
  lines.push('\n' + '─'.repeat(60));
  lines.push(`${c.fail}${fail} fail${c.reset}  ${c.warn}${warn} warn${c.reset}  ${c.pass}${pass} pass${c.reset}`);
  lines.push(fail ? `\n${c.fail}FAILED — fix critical issues before connecting.${c.reset}` : `\n${c.pass}OK${c.reset}`);

  return lines.join('\n');
}

export function summarize(results) {
  return {
    fail:  results.filter(r => r.status === 'fail').length,
    warn:  results.filter(r => r.status === 'warn').length,
    pass:  results.filter(r => r.status === 'pass').length,
    total: results.length,
  };
}

function statusLabel(s) {
  return { fail: 'FAIL', warn: 'WARN', pass: 'PASS' }[s] ?? s.toUpperCase();
}
