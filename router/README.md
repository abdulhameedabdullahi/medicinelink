# router

One Cloudflare Worker (`https://ml-router.medicinelink.workers.dev`, local port 8787 under `npm run dev:all`) that serves two things.

**1. The model router** (`/api/v1/...`, `src/index.js`, `src/providers.js`). MedicineLink pays for the model: the browser calls the Worker, which adds the provider key on its side and fails over three Groq free-tier models → two Cloudflare Workers AI models (the `AI` binding, no key, `src/workers-ai.js`) → an OpenRouter free model → a paid OpenRouter model only while the account has credit, in the order of `src/providers.js`. When every provider is rate-limited it waits for the first one that frees up (up to 15 s), then answers with the "very busy" message. The model is always the router's own, never the one a request names. OpenRouter calls carry `provider.data_collection: "deny"`. Check each provider with real keys: `node tests/browser/model-check.mjs --models chain:all` (Workers AI uses your `npx wrangler login`; report in `audit/model-check/`). It refuses any request carrying `Authorization`, `x-api-key` or `api-key`, so a visitor's key can never pass through it. Limits per IP and a daily cap per provider.

**2. The hold service** (`/api/holds`, `src/holds.js`).

| Route | Who may call it |
|---|---|
| `POST /api/holds` | A pharmacy's own origin, for that pharmacy only |
| `GET /api/holds/:id` | The patient app, by the unguessable id |
| `GET /api/pharmacies/:pid/holds` | That pharmacy's origin, with `X-ML-Pin` |
| `POST /api/holds/:id/decision` | That pharmacy's origin, with `X-ML-Pin` (`hold` or `decline`) |

It stores only pharmacy, item, quantity, first name, pick-up time, an optional WhatsApp number and the status, in KV (`RL_KV`), deleted after 24 hours. Inputs are validated with length limits; names with HTML are refused; CORS is limited to our origins; logs contain no personal data; creates and PIN failures are rate-limited per IP.

Secrets (names only): `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `PIN_PHARMACY_1`, `PIN_PHARMACY_2`, `PIN_PHARMACY_3`. Locally they go in `router/.dev.vars` (git-ignored). Deploy steps: [docs/DEPLOY.md](../docs/DEPLOY.md). Tests: `tests/holds.test.mjs`, `tests/router.test.mjs`.
