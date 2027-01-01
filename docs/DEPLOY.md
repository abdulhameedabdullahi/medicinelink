# Deploying MedicineLink

This file has no keys or secrets in it. Seven static sites go on Netlify (the patient app, four pharmacy hosting sites, the checker and AgentLens), and one Cloudflare Worker serves the model router, the hold service and the pharmacists' published stock.

The production addresses are already set in every manifest, bridge, CSP and allow-list. Deploying means creating the hosts under exactly these names. The local dev server (`dev-server.mjs`) maps them to `localhost` when you work locally.

## 1. The sites

| Netlify site name (proposed) | Address | Folder to publish |
|---|---|---|
| `medicinelink` | https://medicinelink.netlify.app | `patient-app` |
| `ml-pharmacies-abuja` | https://ml-pharmacies-abuja.netlify.app | `pharmacy-kit/hosts/abuja` |
| `ml-pharmacies-kano` | https://ml-pharmacies-kano.netlify.app | `pharmacy-kit/hosts/kano` |
| `ml-pharmacies-kaduna` | https://ml-pharmacies-kaduna.netlify.app | `pharmacy-kit/hosts/kaduna` |
| `ml-pharmacies-lagos` | https://ml-pharmacies-lagos.netlify.app | `pharmacy-kit/hosts/lagos` |
| `ml-checker` | https://ml-checker.netlify.app | `checker` |
| `ml-agentlens` | https://ml-agentlens.netlify.app | `agentlens/web` |

Each pharmacy hosting site serves five pharmacies at their own base paths (`/fatimas-chemist/` …), each with its own `agent-manifest.json` and network. The five share one `runtime/`, `brand/` and `data/` folder at the site root; the site's `_redirects` serves `/<slug>/runtime/*` from there.

The old addresses `ml-pharmacy-1`, `-2` and `-3` were never deployed. If you want them anyway, `pharmacy-kit/redirects/ml-pharmacy-{1,2,3}/` are ready-made sites that send every path to the pharmacy's new address (Al-Hasan, Fatima's Chemist, Unity) with a 301.

Run this right before deploying, so each pharmacy's "Stock updated …" time is recent:

```
node scripts/generate-demo-pharmacies.mjs --check
npm run build:pharmacies
```

Then deploy each folder. No `netlify.toml` sets `publish`, so deploy the folder directly:

```
netlify deploy --prod --dir pharmacy-kit/hosts/kano --site ml-pharmacies-kano
```

Never deploy `tests/` (the malicious fixture pharmacy lives there) or `router/.dev.vars`.

## 2. The worker (router and hold service)

It must answer at `https://ml-router.medicinelink.workers.dev`. That needs your Cloudflare workers subdomain to be `medicinelink`. If it is not, change these to the new address:

- `llm_router.base_url` in every `agent-manifest.json` (for the pharmacies, change `pharmacy-kit/template/` and rebuild);
- `holds_api` in `patient-app/config.json` and `pharmacy-kit/template/config.json`;
- the `connect-src` in `patient-app/netlify.toml`, `checker/netlify.toml` and the hosting sites' `netlify.toml` (written by `pharmacy-kit/build.js`);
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


**Pharmacy PINs.** One secret per pharmacy (20). For the demo each must match `demo_pin` in that pharmacy's `profile.json`, because its dashboard fills that value in for judges. The PIN is the real gate: five pharmacies share each hosting site's origin, so the origin alone does not say which pharmacy is asking.

| Secret | Pharmacy | Demo value |
|---|---|---|
| `PIN_WUSE_CORNER_PHARMACY` | Wuse Corner Pharmacy, Abuja (FCT) (sample) | 961336 |
| `PIN_GARKI_DAYBREAK_PHARMACY` | Garki Daybreak Pharmacy, Abuja (FCT) (sample) | 882780 |
| `PIN_MAITAMA_LANTERN_CHEMIST` | Maitama Lantern Chemist, Abuja (FCT) (sample) | 722805 |
| `PIN_GWARINPA_HILLSIDE_PHARMACY` | Gwarinpa Hillside Pharmacy, Abuja (FCT) (sample) | 363804 |
| `PIN_KUBWA_KINDRED_CHEMIST` | Kubwa Kindred Chemist, Abuja (FCT) (sample) | 333624 |
| `PIN_AL_HASAN_PHARMACY` | Al-Hasan Pharmacy, Kano (sample) | 482193 |
| `PIN_FATIMAS_CHEMIST` | Fatima's Chemist, Kano (sample) | 593204 |
| `PIN_UNITY_PHARMACY` | Unity Pharmacy, Kano (sample) | 604315 |
| `PIN_TARAUNI_CARE_CHEMIST` | Tarauni Care Chemist, Kano (sample) | 377508 |
| `PIN_GYADI_GYADI_FAMILY_PHARMACY` | Gyadi-Gyadi Family Pharmacy, Kano (sample) | 591456 |
| `PIN_BARNAWA_MERCY_CHEMIST` | Barnawa Mercy Chemist, Kaduna (sample) | 542617 |
| `PIN_MALALI_RIVERSIDE_PHARMACY` | Malali Riverside Pharmacy, Kaduna (sample) | 462906 |
| `PIN_KAWO_JUNCTION_PHARMACY` | Kawo Junction Pharmacy, Kaduna (sample) | 246583 |
| `PIN_UNGWAN_RIMI_NEIGHBOURHOOD_CHEMIST` | Ungwan Rimi Neighbourhood Chemist, Kaduna (sample) | 771772 |
| `PIN_SABON_TASHA_DAWN_PHARMACY` | Sabon Tasha Dawn Pharmacy, Kaduna (sample) | 163354 |
| `PIN_YABA_LAGOON_PHARMACY` | Yaba Lagoon Pharmacy, Lagos (sample) | 446408 |
| `PIN_IKEJA_CROSSROADS_CHEMIST` | Ikeja Crossroads Chemist, Lagos (sample) | 240480 |
| `PIN_SURULERE_PALMVIEW_PHARMACY` | Surulere Palmview Pharmacy, Lagos (sample) | 457399 |
| `PIN_LEKKI_SEABREEZE_PHARMACY` | Lekki Seabreeze Pharmacy, Lagos (sample) | 970397 |
| `PIN_IKORODU_MARKET_CHEMIST` | Ikorodu Market Chemist, Lagos (sample) | 942312 |

If a PIN secret is missing, that pharmacy's dashboard says the service is not set up. Holds are still accepted, but nobody can answer them or publish stock. The old `PIN_PHARMACY_1/2/3` secrets are no longer read and can be deleted.

Optional variables (`[vars]` in `wrangler.toml`): daily caps per provider (`GROQ`, `GROQ_3`, `WORKERS_AI`, `WORKERS_AI_2`, `OPENROUTER_FREE_1`, `OPENROUTER_PAID`, as `<ID>_DAILY_REQUESTS`), `RETRY_MAX_WAIT_MS`, `RETRIES_ON_429`, models, `IP_REQUESTS_PER_HOUR`, `HOLD_CREATES_PER_HOUR` (default 10) and `PIN_FAILURES_PER_HOUR` (default 10).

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
