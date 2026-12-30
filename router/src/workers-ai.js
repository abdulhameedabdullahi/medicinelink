// Cloudflare Workers AI through the worker's AI binding (env.AI): no key, no outside host.
// Free allocation: 10,000 neurons a day, reset at 00:00 UTC. GLM 4.7 Flash and
// gpt-oss-120b carry Cloudflare's "zero data retention" badge.
//
// env.AI.run takes OpenAI-style messages and tools. Models answer in different shapes,
// so the answer is turned into an OpenAI chat completion here, and into a one-chunk
// event stream when the request asked for a stream. The browser runtime reads either.

/** One call, as a fetch-like Response, so the router treats every provider alike. */
export async function callWorkersAi(env, p, payload, timeoutMs) {
  const ai = env?.[p.binding];
  if (!ai?.run) return errorResponse(503, 'no AI binding');
  const { messages, tools, tool_choice: toolChoice, temperature, stream } = payload;
  const inputs = { messages };
  if (tools?.length) inputs.tools = tools;
  if (toolChoice && p.toolChoice) inputs.tool_choice = toolChoice;
  if (temperature !== undefined) inputs.temperature = temperature;
  if (payload.max_tokens) inputs[p.maxTokensField || 'max_tokens'] = payload.max_tokens;
  Object.assign(inputs, p.extraInputs || {});

  let timer;
  let out;
  try {
    out = await Promise.race([
      ai.run(p.model, inputs),
      new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'AbortError' })), timeoutMs); }),
    ]);
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    const msg = String(err?.message || err);
    // 4006: the account's daily free neurons are used up. Treat it as a daily limit.
    if (/4006|neuron|allocation|quota|rate limit|capacity|too many/i.test(msg)) return errorResponse(429, msg);
    return errorResponse(502, msg);
  } finally {
    clearTimeout(timer);
  }
  const completion = toCompletion(out, p.model);
  if (!completion) return errorResponse(502, 'unrecognised Workers AI answer');
  if (stream === true) {
    return new Response(toEventStream(completion), { status: 200, headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' } });
  }
  return new Response(JSON.stringify(completion), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function errorResponse(status, message) {
  return new Response(JSON.stringify({ error: { message: String(message).slice(0, 300) } }), { status, headers: { 'Content-Type': 'application/json' } });
}

const asArgs = (a) => (typeof a === 'string' ? a : JSON.stringify(a ?? {}));
let seq = 0;
const callId = () => `call_wai_${Date.now().toString(36)}_${(seq++).toString(36)}`;

/** Any of the shapes Workers AI models answer in → an OpenAI chat.completion, or null. */
export function toCompletion(out, model) {
  if (!out || typeof out !== 'object') return null;
  const base = { id: out.id || `wai-${Date.now().toString(36)}`, object: 'chat.completion', created: out.created || Math.floor(Date.now() / 1000), model: out.model || model };
  const usage = out.usage ? { usage: out.usage } : {};

  // OpenAI shape (GLM 4.7 Flash and newer models).
  if (Array.isArray(out.choices) && out.choices[0]?.message) {
    const choices = out.choices.map((c, i) => {
      const m = c.message || {};
      const toolCalls = (m.tool_calls || []).map((tc) => ({ id: tc.id || callId(), type: 'function', function: { name: tc.function?.name ?? tc.name, arguments: asArgs(tc.function?.arguments ?? tc.arguments) } }));
      const message = { role: 'assistant', content: m.content ?? null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) };
      return { index: c.index ?? i, message, finish_reason: toolCalls.length ? 'tool_calls' : (c.finish_reason || 'stop') };
    });
    return { ...base, choices, ...usage };
  }

  // Responses-API shape: output: [{ type: 'message', content: [{ type: 'output_text', text }] }, { type: 'function_call', call_id, name, arguments }]
  if (Array.isArray(out.output)) {
    const text = out.output.filter((o) => o.type === 'message').flatMap((o) => o.content || []).filter((c) => c.type === 'output_text' || c.type === 'text').map((c) => c.text).join('');
    const toolCalls = out.output.filter((o) => o.type === 'function_call').map((o) => ({ id: o.call_id || o.id || callId(), type: 'function', function: { name: o.name, arguments: asArgs(o.arguments) } }));
    return message(base, text || null, toolCalls, usage);
  }

  // Classic Workers AI shape: { response, tool_calls: [{ name, arguments }] }
  if ('response' in out || Array.isArray(out.tool_calls)) {
    const toolCalls = (out.tool_calls || []).map((tc) => ({ id: tc.id || callId(), type: 'function', function: { name: tc.function?.name ?? tc.name, arguments: asArgs(tc.function?.arguments ?? tc.arguments) } }));
    const text = typeof out.response === 'string' ? out.response : (out.response == null ? null : JSON.stringify(out.response));
    return message(base, text, toolCalls, usage);
  }
  return null;
}

function message(base, content, toolCalls, usage) {
  return {
    ...base,
    choices: [{ index: 0, message: { role: 'assistant', content, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) }, finish_reason: toolCalls.length ? 'tool_calls' : 'stop' }],
    ...usage,
  };
}

/** A whole completion as one streamed chunk, then usage, then [DONE]. */
export function toEventStream(c) {
  const m = c.choices[0].message;
  const delta = { role: 'assistant', ...(m.content ? { content: m.content } : {}), ...(m.tool_calls ? { tool_calls: m.tool_calls.map((tc, index) => ({ index, ...tc })) } : {}) };
  const chunk = { id: c.id, object: 'chat.completion.chunk', created: c.created, model: c.model, choices: [{ index: 0, delta, finish_reason: c.choices[0].finish_reason }] };
  const usage = c.usage ? `data: ${JSON.stringify({ id: c.id, object: 'chat.completion.chunk', created: c.created, model: c.model, choices: [], usage: c.usage })}\n\n` : '';
  return `data: ${JSON.stringify(chunk)}\n\n${usage}data: [DONE]\n\n`;
}
