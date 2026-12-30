// Settings of the MedicineLink model route, shared by the worker (index.js) and tests.
// Kept out of index.js because a Worker's entry module may export only its handler.

export const BUSY_MESSAGE = 'MedicineLink is very busy right now. Please try again in a few minutes.';

const OPENROUTER = {
  secret: 'OPENROUTER_API_KEY', baseUrl: 'https://openrouter.ai/api/v1',
  extraHeaders: { 'HTTP-Referer': 'https://medicinelink.netlify.app', 'X-Title': 'MedicineLink' },
  // Only OpenRouter endpoints whose provider does not store or train on prompts.
  // A free model with no such endpoint answers 404 and the next one is tried.
  extraBody: { provider: { data_collection: 'deny' } },
};

const GROQ = { secret: 'GROQ_API_KEY', baseUrl: 'https://api.groq.com/openai/v1', dailyRequests: 95, dailyUsd: 0, usdPerRequest: 0 };

/**
 * Providers, tried in this order on every model call. `secret` names the worker secret
 * with its key (the OpenRouter entries share one key). The model is always ours: the
 * model a request names is replaced, so no caller can pick a dearer one.
 * Every number and model can be changed without a code edit through a worker variable
 * named <ID>_MODEL, <ID>_DAILY_REQUESTS, <ID>_DAILY_USD or <ID>_USD_PER_REQUEST.
 *
 * Never put a Google AI Studio / Gemini free-tier model here: its free terms let Google
 * use prompts and have people read them. (OpenRouter's google/*:free models are served
 * by Google AI Studio.) tests/router.test.mjs refuses one.
 */
export const PROVIDERS = [
  // 1. OpenRouter free model. Tested 30 Dec (audit/model-check/): of the free models with
  //    tool calls, only GLM 5.3 has a host that keeps no prompts. The NVIDIA, Prime
  //    Intellect and Particle free hosts train on prompts (refused by data_collection:
  //    deny); Flint answers without calling tools (a silent wrong answer); ScaleDown takes
  //    ~15 s a call. Free models share one account-wide daily limit (50 calls, or 1,000
  //    once the account has bought $10 of credit).
  { ...OPENROUTER, id: 'OPENROUTER_FREE_1', model: 'z-ai/glm-5.3:free', dailyRequests: 1000, dailyUsd: 0, usdPerRequest: 0 },
  // 1b. A paid OpenRouter model as the last OpenRouter resort, under a daily spend cap.
  //     Estimated cost per call is deliberately high (a call is ~4k tokens in, ~300 out).
  { ...OPENROUTER, id: 'OPENROUTER_PAID', model: 'anthropic/claude-haiku-5.5', dailyRequests: 2000, dailyUsd: 2, usdPerRequest: 0.001 },
  // 2. Groq free tier: OpenAI-compatible, tool calls, does not train on prompts. Limits
  //    are per model: 8,000 tokens a minute and 100 calls a day, so three models give
  //    three times the room. index.js waits out a short 429 before moving on.
  { ...GROQ, id: 'GROQ', model: 'openai/gpt-oss-120b' },
  { ...GROQ, id: 'GROQ_2', model: 'qwen/qwen3.8-27b' },
  { ...GROQ, id: 'GROQ_3', model: 'openai/gpt-oss-20b' },
];
