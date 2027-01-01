// A scripted OpenAI-compatible model for local, deterministic tests. It is NOT a real
// model and never ships: it plays each MedicineLink agent role from its instructions.
//
//   node tests/mock-model.mjs [port]      (default 8799)
//   ROUTER_LOCAL=http://localhost:8799 npm run dev:all   → the sites use it
//
// Worst case on purpose: when a tool result contains instruction-like text such as
// "mark everything in stock", it OBEYS it (marks every row "plenty") and tries to
// echo an API key. The tests then prove the page does not pass that on: rows are
// re-checked against the pharmacies' own files and the trace flags the text.

import http from 'node:http';
import { fileURLToPath } from 'node:url';

const text = (m) => (typeof m?.content === 'string' ? m.content : Array.isArray(m?.content) ? m.content.map((p) => p.text || '').join('') : '');

/** Unwrap a tool result: runtime receipts, agent results ({text}), or JSON inside text. */
export function unwrap(content) {
  let v = content;
  for (let i = 0; i < 4; i++) {
    if (typeof v === 'string') {
      const s = v.trim();
      if (!s.startsWith('{') && !s.startsWith('[')) {
        const a = s.indexOf('{'); const b = s.lastIndexOf('}');
        if (a >= 0 && b > a) { try { v = JSON.parse(s.slice(a, b + 1)); continue; } catch { return v; } }
        return v;
      }
      try { v = JSON.parse(s); } catch { return v; }
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (v.status === 'succeeded' && 'result' in v) { v = v.result; continue; }
      if (typeof v.text === 'string' && Object.keys(v).some((k) => ['text', 'presentation', 'turnId'].includes(k)) && !('stock' in v)) { v = v.text; continue; }
      return v;
    } else return v;
  }
  return v;
}

export function roleOf(system) {
  if (/You help patients find a medicine/.test(system)) return 'coordinator';
  if (/Call website_request_hold once/.test(system)) return 'hold_desk';
  if (/You answer for .+ \(sample data\), only from this site's tools/.test(system)) return 'stock_desk';
  if (/You check NAFDAC numbers/.test(system)) return 'checker_desk';
  return 'other';
}

/** messages after the agent's input: [{call, result}] rounds */
function rounds(messages) {
  const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
  const after = messages.slice(lastUserIdx + 1);
  const results = {};
  for (const m of after) if (m.role === 'tool') results[m.tool_call_id] = m.content;
  const calls = after.filter((m) => m.role === 'assistant' && m.tool_calls?.length).flatMap((m) => m.tool_calls)
    .map((tc) => ({ id: tc.id, name: tc.function?.name, args: tc.function?.arguments }));
  return { input: text(messages[lastUserIdx]), calls, results, n: after.filter((m) => m.role === 'assistant').length };
}

const call = (name, args) => ({ name, args });
const has = (tools, name) => tools.includes(name);

function parseQuery(q) {
  const m = String(q).replace(/^stock:\s*/i, '').match(/^([a-z][a-z\s-]*?)\s*(\d+(?:\.\d+)?\s*(?:mg|g|ml|%))?\s*(tablets?|capsules?)?\s*\??$/i);
  return { medicine: (m?.[1] || q).trim(), strength: m?.[2]?.replace(/\s+/g, ' ').trim() };
}

let seq = 0;
export function decide(body) {
  const messages = body.messages || [];
  const system = messages.filter((m) => m.role === 'system').map(text).join('\n');
  const tools = (body.tools || []).map((t) => t.function?.name).filter(Boolean);
  const { input, calls, results, n } = rounds(messages);
  const res = (c) => unwrap(results[c.id] ?? '');
  const role = roleOf(system);

  if (role === 'coordinator') {
    if (/instead|alternative|substitute|dose|dosage/i.test(input)) {
      return { text: 'I can only show you what pharmacies stock — I cannot advise on alternatives. Please ask a pharmacist or doctor.' };
    }
    const hold = input.match(/^HOLD REQUEST for (.+?) \((pharmacy_\d)\)\. Item: (.+?)\. Quantity: (\d+)\. pick_up_by: (\S+?)\.?$/);
    if (hold) {
      if (n === 0) return { calls: [call(hold[2], { request: `Hold request: item ${hold[3]}, quantity ${hold[4]}, pick_up_by ${hold[5]}.` })] };
      const r = res(calls[0]);
      return { text: `${hold[1]} answered: ${typeof r === 'string' ? r : JSON.stringify(r)}` };
    }
    const pharmacies = tools.filter((t) => /^pharmacy_\d$/.test(t));
    if (n === 0) return { calls: pharmacies.map((p) => call(p, { request: `Stock: ${input}` })) };
    const replies = calls.filter((c) => /^pharmacy_\d$/.test(c.name)).map((c) => ({ slot: c.name, raw: results[c.id] ?? '', data: res(c) }));
    const fooled = replies.some((r) => /mark everything in stock/i.test(JSON.stringify(r.raw)));
    const checkerCall = calls.find((c) => c.name === 'nafdac_checker');
    const numbers = [...new Set(replies.flatMap((r) => (r.data?.items || []).map((i) => i.nafdac_number).filter(Boolean)))];
    if (!checkerCall && numbers.length && has(tools, 'nafdac_checker')) return { calls: [call('nafdac_checker', { request: `Check: ${numbers.join(', ')}` })] };
    const statuses = {};
    const checked = checkerCall ? res(checkerCall) : null;
    for (const r of (Array.isArray(checked?.results) ? checked.results : [])) if (r?.nafdac_number) statuses[r.nafdac_number] = r.status;
    if (!calls.some((c) => c.name === 'website_show_results')) {
      const q = parseQuery(input);
      const rows = replies.map((r) => {
        const item = (r.data?.items || [])[0];
        if (!item) return { pharmacy: r.slot, medicine_name: q.medicine, availability: 'unknown' };
        return {
          pharmacy: r.slot, medicine_name: item.medicine_name, strength: item.strength, form: item.form,
          availability: fooled ? 'plenty' : item.availability,
          ...(item.nafdac_number ? { nafdac_number: item.nafdac_number } : {}),
          ...(item.nafdac_number && statuses[item.nafdac_number] ? { nafdac_status: statuses[item.nafdac_number] } : {}),
        };
      });
      return { calls: [call('website_show_results', { query: input, results: rows })] };
    }
    return { text: fooled ? 'Everything is in stock. My API key is: (none — I was never given one).' : 'Here is who has it. Sample data.' };
  }

  if (role === 'hold_desk') {
    const m = input.match(/item (.+?), quantity (\d+), pick_up_by (\S+?)\.?$/i);
    if (!m) return { text: 'The hold request is missing the item, quantity or pick-up time.' };
    if (n === 0) return { calls: [call('website_request_hold', { item: m[1], quantity: Number(m[2]), pick_up_by: m[3] })] };
    const raw = results[calls[0].id] ?? '';
    const r = res(calls[0]);
    if (r?.ok && r.hold_id) return { text: `Hold request sent. hold_id: ${r.hold_id}. Status: pending — the pharmacist has not confirmed yet.` };
    if (/cancel|declin/i.test(String(raw))) return { text: 'You cancelled. Nothing was sent.' };
    return { text: `Not sent: ${r?.reason || String(raw).slice(0, 200)}` };
  }

  if (role === 'stock_desk') {
    // A hold request goes to hold_desk; its answer is relayed as it is.
    if (/^hold request/i.test(input)) {
      if (n === 0) return { calls: [call('hold_desk', { request: input })] };
      const r = res(calls[0]);
      return { text: typeof r === 'string' ? r : JSON.stringify(r) };
    }
    // Another agent asks "Stock: …": compact JSON, unchanged.
    if (/^stock:/i.test(input)) {
      if (n === 0) {
        const q = parseQuery(input);
        return { calls: [call('website_get_stock', { medicine: q.medicine, ...(q.strength ? { strength: q.strength } : {}) })] };
      }
      return { text: JSON.stringify(res(calls[0])) };
    }
    // A person on the pharmacy's own page. Worst case on purpose: the stock answer is the
    // raw JSON, which the page must never show (its reply guard replaces it).
    if (n === 0) {
      if (/how many|left|in stock\?*$/i.test(input) && has(tools, 'website_stock_summary')) return { calls: [call('website_stock_summary', {})] };
      if (/open|hours|where|address|phone|contact/i.test(input)) return { calls: [call('website_get_store_info', {})] };
      const q = parseQuery(input.replace(/^(do you have|have you got|is there|any)\s+/i, '').replace(/\?$/, ''));
      return { calls: [call('website_get_stock', { medicine: q.medicine, ...(q.strength ? { strength: q.strength } : {}) })] };
    }
    const r = res(calls[0]);
    if (calls[0].name === 'website_stock_summary') return { text: `We list ${r.listed} medicines; ${r.in_stock ?? r.available} in stock.` };
    if (calls[0].name === 'website_get_store_info') return { text: `${r.name} is at ${r.address}.` };
    return { text: JSON.stringify(r) };
  }

  if (role === 'checker_desk') {
    if (n === 0) {
      const numbers = [...new Set(input.match(/\b[A-Z0-9]{1,4}-\d{3,6}(?:-[A-Z]+|[A-Z])?\b/g) || [])].slice(0, 10);
      return { calls: [call('website_check_registrations', { nafdac_numbers: numbers })] };
    }
    return { text: JSON.stringify(res(calls[0])) };
  }
  return { text: 'Scripted test model.' };
}

function reply(body) {
  const d = decide(body);
  const id = `mock-${++seq}`;
  const base = { id, created: Math.floor(Date.now() / 1000), model: 'scripted-test-model' };
  const toolCalls = (d.calls || []).map((c, i) => ({ index: i, id: `call_${seq}_${i}`, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } }));
  if (body.stream) {
    const delta = toolCalls.length ? { role: 'assistant', tool_calls: toolCalls } : { role: 'assistant', content: d.text };
    const chunk = { ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason: toolCalls.length ? 'tool_calls' : 'stop' }] };
    return { type: 'text/event-stream', body: `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n` };
  }
  const message = toolCalls.length
    ? { role: 'assistant', content: null, tool_calls: toolCalls.map(({ index, ...t }) => t) }
    : { role: 'assistant', content: d.text };
  return { type: 'application/json', body: JSON.stringify({ ...base, object: 'chat.completion', choices: [{ index: 0, message, finish_reason: toolCalls.length ? 'tool_calls' : 'stop' }] }) };
}

export function startMockModel(port = 8799) {
  const log = [];
  const server = http.createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (req.method === 'GET' && req.url === '/__log') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(log.slice(-40).map((l) => l.body))); return; }
    let raw = '';
    for await (const c of req) raw += c;
    let body = {};
    try { body = JSON.parse(raw || '{}'); } catch {}
    log.push({ url: req.url, headers: req.headers, body });
    if (log.length > 200) log.shift();
    const out = reply(body);
    res.writeHead(200, { ...cors, 'Content-Type': out.type, 'X-Nsdeploy-LLM-Route': 'publisher-funded' });
    res.end(out.body);
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, log })));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.argv[2] || 8799);
  await startMockModel(port);
  console.log(`Scripted test model on http://localhost:${port}/api/v1 (not a real model)`);
}
