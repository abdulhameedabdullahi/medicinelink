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
  // 1. OpenRouter free models. Free models share one account-wide daily limit, so these
  //    help when one model's host is down or busy, not when that limit is used up.
  { ...OPENROUTER, id: 'OPENROUTER_FREE_1', model: 'z-ai/glm-5.3:free', dailyRequests: 1000, dailyUsd: 0, usdPerRequest: 0 },
  { ...OPENROUTER, id: 'OPENROUTER_FREE_2', model: 'nvidia/nemotron-3-ultra-550b-a55b:free', dailyRequests: 1000, dailyUsd: 0, usdPerRequest: 0 },
  { ...OPENROUTER, id: 'OPENROUTER_FREE_3', model: 'nvidia/nemotron-3.5-super-vl:free', dailyRequests: 1000, dailyUsd: 0, usdPerRequest: 0 },
  // 1b. A paid OpenRouter model as the last OpenRouter resort, under a daily spend cap.
  //     Estimated cost per call is deliberately high (a call is ~4k tokens in, ~300 out).
  { ...OPENROUTER, id: 'OPENROUTER_PAID', model: 'anthropic/claude-haiku-5.5', dailyRequests: 2000, dailyUsd: 2, usdPerRequest: 0.001 },
  // 2. Groq free tier: OpenAI-compatible, tool calls, does not train on prompts.
  //    Free-tier limits are per model and per day; the request cap stays under them.
  {
    id: 'GROQ', secret: 'GROQ_API_KEY', baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b', dailyRequests: 900, dailyUsd: 0, usdPerRequest: 0,
  },
];
