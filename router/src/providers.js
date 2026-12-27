// Settings of the MedicineLink model route, shared by the worker (index.js) and tests.
// Kept out of index.js because a Worker's entry module may export only its handler.

export const BUSY_MESSAGE = 'MedicineLink is very busy right now. Please try again in a few minutes.';

/**
 * Providers, tried in this order. `secret` names the worker secret with its key.
 * `model: null` keeps the model the site's network asked for (OpenRouter names).
 * Every number can be changed without a code edit through a worker variable named
 * <ID>_MODEL, <ID>_DAILY_REQUESTS, <ID>_DAILY_USD or <ID>_USD_PER_REQUEST.
 */
export const PROVIDERS = [
  {
    id: 'OPENROUTER', secret: 'OPENROUTER_API_KEY', baseUrl: 'https://openrouter.ai/api/v1',
    model: null, dailyRequests: 2000, dailyUsd: 2, usdPerRequest: 0.001,
    extraHeaders: { 'HTTP-Referer': 'https://medicinelink.netlify.app', 'X-Title': 'MedicineLink' },
  },
  {
    id: 'OTARI', secret: 'OTARI_API_KEY', baseUrl: 'https://api.otari.ai/api/v1',
    model: 'alibaba/qwen3.8-flash', dailyRequests: 2000, dailyUsd: 2, usdPerRequest: 0.001,
  },
  {
    // Free tier, OpenAI-compatible, supports tool calls. Free-tier limits are per model
    // and per day, so the request cap stays under them; spend is 0 on the free tier.
    id: 'GROQ', secret: 'GROQ_API_KEY', baseUrl: 'https://api.groq.com/openai/v1',
    model: 'openai/gpt-oss-120b', dailyRequests: 900, dailyUsd: 0, usdPerRequest: 0,
  },
];

