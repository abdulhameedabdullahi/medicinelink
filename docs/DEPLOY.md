# Deploying MedicineLink

This file has no keys or secrets in it. Six static sites go on Netlify, and one Cloudflare Worker serves both the model router and the hold service.

The production addresses are already set in every manifest, bridge, CSP and allow-list. Deploying means creating the hosts under exactly these names. The local dev server (`dev-server.mjs`) maps them to `localhost` when you work locally.

## 1. The sites

| Netlify site name | Address | Folder to publish |
|---|---|---|
| `medicinelink` | https://medicinelink.netlify.app | `patient-app` |
| `ml-pharmacy-1` | https://ml-pharmacy-1.netlify.app | `pharmacy-kit/sites/pharmacy-1/dist` |
| `ml-pharmacy-2` | https://ml-pharmacy-2.netlify.app | `pharmacy-kit/sites/pharmacy-2/dist` |
| `ml-pharmacy-3` | https://ml-pharmacy-3.netlify.app | `pharmacy-kit/sites/pharmacy-3/dist` |
| `ml-checker` | https://ml-checker.netlify.app | `checker` |
| `ml-agentlens` | https://ml-agentlens.netlify.app | `agentlens/web` |

Run this right before deploying, so each pharmacy's "Stock updated …" time is recent:

```
npm run build:pharmacies
```

Then deploy each folder. No `netlify.toml` sets `publish`, so deploy the folder directly:

```
netlify deploy --prod --dir pharmacy-kit/sites/pharmacy-1/dist --site ml-pharmacy-1
```

Never deploy `tests/` (the malicious fixture pharmacy lives there) or `router/.dev.vars`.

## 2. The worker (router and hold service)

It must answer at `https://ml-router.medicinelink.workers.dev`. That needs your Cloudflare workers subdomain to be `medicinelink`. If it is not, change these to the new address:

- `llm_router.base_url` in every `agent-manifest.json` (for the pharmacies, change `pharmacy-kit/template/` and rebuild);
- `holds_api` in `patient-app/config.json` and `pharmacy-kit/template/config.json`;
- the `connect-src` in `patient-app/netlify.toml`, `checker/netlify.toml` and `pharmacy-kit/template/netlify.toml`;
- the `--own-origin` list in `package.json`;
- `LIVE_TO_LOCAL` in `dev-server.mjs`.

### KV setup

Both the rate-limit counters and the hold requests use one KV namespace, bound as `RL_KV`. In `router/`:

```
npx wrangler kv namespace create RL_KV
```

Put the printed id in `router/wrangler.toml`, under `[[kv_namespaces]]`, in the `id` field (it is now `REPLACE_WITH_KV_NAMESPACE_ID`). Then deploy:

```
npx wrangler deploy
```

Hold requests delete themselves after 24 hours (`expirationTtl`), so there is nothing to clean up.

**Free-tier note.** KV allows 1,000 writes a day on the free plan.

- Creating a hold costs about 3 writes, and answering one about 2.
- Status checks are reads, which are free up to 100,000 a day.
- The model route writes about 2 counters per model call. That is the main use, and a busy demo day could get close to the write limit.

If that becomes a problem, either upgrade to the Workers Paid plan or raise the counters' window.

### Secrets (names only)

You type each value yourself, in `router/`: `npx wrangler secret put <NAME>`.

| Secret | What it is |
|---|---|
| `GROQ_API_KEY` | Groq free tier, tried first (three models). Free limits: 8,000 tokens a minute and about 100 calls a day per model. |
| `OPENROUTER_API_KEY` | OpenRouter free model, after Workers AI. The paid OpenRouter model is used only while the account has credit (checked hourly); with $0 credit it is skipped. Free models allow 50 calls a day per account (1,000 once $10 of credit has been bought). |

Workers AI needs no secret: the `[ai]` binding in `wrangler.toml` gives the Worker `env.AI`, on the account you deploy with (free: 10,000 neurons a day, reset 00:00 UTC). Provider order: Groq → Workers AI → OpenRouter free → OpenRouter paid (credit only). Results per provider: `audit/model-check/REPORT.md`.
| `PIN_PHARMACY_1` | The Requests-screen PIN for Al-Hasan Pharmacy (sample). |
| `PIN_PHARMACY_2` | The PIN for Fatima's Chemist (sample). |
| `PIN_PHARMACY_3` | The PIN for Unity Pharmacy (sample). |

For the demo, the PINs must match `demo_pin` in each sample pharmacy's `profile.json` (482193, 593204 and 604315), because the Requests screen fills that value in for judges. If a PIN secret is missing, that pharmacy's Requests screen says the service is not set up. Holds are still accepted, but nobody can answer them.

Optional variables (`[vars]` in `wrangler.toml`): daily caps per provider (`GROQ`, `GROQ_2`, `GROQ_3`, `WORKERS_AI`, `WORKERS_AI_2`, `OPENROUTER_FREE_1`, `OPENROUTER_PAID`, as `<ID>_DAILY_REQUESTS`), `RETRY_MAX_WAIT_MS`, `RETRIES_ON_429`, models, `IP_REQUESTS_PER_HOUR`, `HOLD_CREATES_PER_HOUR` (default 10) and `PIN_FAILURES_PER_HOUR` (default 10).

## 3. CORS, CSP and frames

These are already set. Check them if you change any address.

- **The worker's CORS** (`router/src/holds.js`, `PHARMACY_ORIGINS` and `PATIENT_ORIGINS`; `router/src/index.js`, `ALLOWED_ORIGINS`):
  - a pharmacy's site may create and answer holds only for that pharmacy;
  - the patient app may only read a hold's status.
- **The pharmacy bridge** (`/bridge/*`): its `frame-ancestors` allows only the patient app, so only MedicineLink can frame it. Its `connect-src` allows only the worker, which is where the hold request is sent from.
- **Allowed callers.** The pharmacy and checker actions accept calls only from the patient app: `callerOrigins` in each `bridge/bridge-actions.js`.
- **Public files.** `agent-manifest.json`, the network file, `stock.json`, `profile.json` and `links.json` send `Access-Control-Allow-Origin: *`, because they are public by design.
- **The patient app's CSP** allows the bridge frames, the worker and the model providers (`connect-src https:`, needed for a judge's own key).
- **Localhost entries.** The allow-lists also include `localhost` origins for development. They are harmless on the live https sites.

## 4. After deploying

1. Open https://medicinelink.netlify.app and run through `audit/TEST-TODAY.md` on the live sites.
2. Run the Stage 1 check against each live site, with a real model request:

   ```
   node ../agentic-web/conformance/check_site.mjs https://medicinelink.netlify.app/
   ```

   Do the same for each pharmacy and the checker. Every site must PASS. `npm run conformance:live` runs them all.
3. Replace the placeholder links in the README's "Try it in 60 seconds" section.

## 5. Keep-live window

The judging period is 11–18 January 2027. Keep every site and the worker live **until at least 25 January 2027**, and do not change provider keys or PINs during that time. Netlify and Cloudflare free plans have no expiry. Just do not delete the sites, and keep an eye on the provider's spend cap.
