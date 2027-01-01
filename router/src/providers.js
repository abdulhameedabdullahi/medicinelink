// Settings of the MedicineLink model route, shared by the worker (index.js) and tests.
// Kept out of index.js because a Worker's entry module may export only its handler.

export const BUSY_MESSAGE = 'MedicineLink is very busy right now. Please try again in a few minutes.';

// Groq free tier: OpenAI-compatible, tool calls, does not train on prompts. Limits are
// per model: 8,000 tokens a minute and 100 calls a day (seen 30 Dec), so each model is
// its own slot. A short 429 moves on to the next slot (index.js).
const GROQ = { kind: 'openai', secret: 'GROQ_API_KEY', baseUrl: 'https://api.groq.com/openai/v1', dailyRequests: 95, dailyUsd: 0, usdPerRequest: 0 };

// Cloudflare Workers AI through the worker's AI binding: no key. 10,000 free neurons a
// day for the whole account (reset 00:00 UTC). dailyRequests keeps each model under it.
const WORKERS_AI = { kind: 'workers-ai', binding: 'AI', dailyUsd: 0, usdPerRequest: 0 };

const OPENROUTER = {
  kind: 'openai', secret: 'OPENROUTER_API_KEY', baseUrl: 'https://openrouter.ai/api/v1',
  extraHeaders: { 'HTTP-Referer': 'https://medicinelink.netlify.app', 'X-Title': 'MedicineLink' },
  // Only OpenRouter endpoints whose provider does not store or train on prompts.
  // A free model with no such endpoint answers 404 and the next one is tried.
  extraBody: { provider: { data_collection: 'deny' } },
};

/**
 * Providers, tried in this order on every model call. The model is always ours: the
 * model a request names is replaced, so no caller can pick a dearer one.
 * Every number and model can be changed without a code edit through a worker variable
 * named <ID>_MODEL, <ID>_DAILY_REQUESTS, <ID>_DAILY_USD or <ID>_USD_PER_REQUEST.
 *
 * Free tiers only, unless the OpenRouter account has credit (needsCredit). Never a
 * Google AI Studio / Gemini free-tier model: its free terms let Google use prompts and
 * have people read them (OpenRouter's google/*:free models are served by Google AI
 * Studio). tests/router.test.mjs refuses one.
 */
export const PROVIDERS = [
  // 1. Groq free tier. gpt-oss reasons less at "low", which saves tokens and time.
  { ...GROQ, id: 'GROQ', model: 'openai/gpt-oss-120b', extraBody: { reasoning_effort: 'low' } },
  //    (GROQ_2, qwen3.8-27b, was removed 31 Dec: in the chat check it skipped the tool on 4
  //    of 11 questions and dropped "Showing results for", audit/chat-check/REPORT.md.)
  { ...GROQ, id: 'GROQ_3', model: 'openai/gpt-oss-20b', extraBody: { reasoning_effort: 'low' } },
  // 2. Workers AI. GLM 4.7 Flash: 5,500 neurons per million input tokens, 36,400 per
  //    million output. gpt-oss-120b: 31,818 and 68,182.
  { ...WORKERS_AI, id: 'WORKERS_AI', model: '@cf/zai-org/glm-4.7-flash', maxTokensField: 'max_completion_tokens', toolChoice: true, dailyRequests: 600 },
  { ...WORKERS_AI, id: 'WORKERS_AI_2', model: '@cf/openai/gpt-oss-120b', maxTokensField: 'max_tokens', dailyRequests: 150 },
  // 3. OpenRouter free. Of the free models with tool calls, only GLM 5.3 has a host that
  //    keeps no prompts (tested 30 Dec, audit/model-check/). 50 free calls a day per
  //    account with no credit bought.
  { ...OPENROUTER, id: 'OPENROUTER_FREE_1', model: 'z-ai/glm-5.3:free', dailyRequests: 50, dailyUsd: 0, usdPerRequest: 0 },
  // 4. Paid OpenRouter, used only while the account has credit (checked hourly).
  { ...OPENROUTER, id: 'OPENROUTER_PAID', model: 'anthropic/claude-haiku-5.5', needsCredit: true, dailyRequests: 2000, dailyUsd: 2, usdPerRequest: 0.001 },
];
