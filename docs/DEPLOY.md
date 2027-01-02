# Deploying MedicineLink

This file has no keys or secrets in it. Seven static sites go on Cloudflare Pages (the patient app, four pharmacy hosting sites, the checker and AgentLens), and one Cloudflare Worker serves the model router, the hold service and the pharmacists' published stock. (Until 2 January 2027 the sites were planned for Netlify; its free credits would run out during judging. Each site keeps its `netlify.toml`, and `_headers` carries the same headers for Pages.)

The production addresses are already set in every manifest, bridge, CSP and allow-list. Deploying means creating the hosts under exactly these names. The local dev server (`dev-server.mjs`) maps them to `localhost` when you work locally.

## 1. The sites

| Cloudflare Pages project | Address | Folder to publish |
|---|---|---|
| `medicinelink` | https://medicinelink.pages.dev | `patient-app` |
| `ml-pharmacies-abuja` | https://ml-pharmacies-abuja.pages.dev | `pharmacy-kit/hosts/abuja` |
| `ml-pharmacies-kano` | https://ml-pharmacies-kano.pages.dev | `pharmacy-kit/hosts/kano` |
| `ml-pharmacies-kaduna` | https://ml-pharmacies-kaduna.pages.dev | `pharmacy-kit/hosts/kaduna` |
| `ml-pharmacies-lagos` | https://ml-pharmacies-lagos.pages.dev | `pharmacy-kit/hosts/lagos` |
| `ml-checker` | https://ml-checker.pages.dev | `checker` |
| `ml-agentlens` | https://ml-agentlens.pages.dev | `agentlens/web` |

Each pharmacy hosting site serves five pharmacies at their own base paths (`/fatimas-chemist/` …), each with its own `agent-manifest.json` and network. The five share one `runtime/`, `brand/` and `data/` folder at the site root; the site's `_redirects` serves `/<slug>/runtime/*` from there.

The old addresses `ml-pharmacy-1`, `-2` and `-3` were never deployed. If you want them anyway, `pharmacy-kit/redirects/ml-pharmacy-{1,2,3}/` are ready-made sites that send every path to the pharmacy's new address (Al-Hasan, Fatima's Chemist, Unity) with a 301.

Run this right before deploying, so each pharmacy's "Stock updated …" time is recent:

```
node scripts/generate-demo-pharmacies.mjs --check
npm run build:pharmacies
```

Then deploy each folder to its Pages project. Run wrangler from `router/`, which has wrangler 3 installed (from the repo root, `npx` would fetch another version):

```
cd router
npx wrangler pages deploy ../patient-app --project-name medicinelink --branch main
npx wrangler pages deploy ../pharmacy-kit/hosts/abuja --project-name ml-pharmacies-abuja --branch main
npx wrangler pages deploy ../pharmacy-kit/hosts/kano --project-name ml-pharmacies-kano --branch main
npx wrangler pages deploy ../pharmacy-kit/hosts/kaduna --project-name ml-pharmacies-kaduna --branch main
npx wrangler pages deploy ../pharmacy-kit/hosts/lagos --project-name ml-pharmacies-lagos --branch main
npx wrangler pages deploy ../checker --project-name ml-checker --branch main
npx wrangler pages deploy ../agentlens/web --project-name ml-agentlens --branch main
```

Each project's production branch is `main`, so these are production deploys. Headers come from each folder's `_headers` (generated from its `netlify.toml`: `node scripts/headers-file.mjs` for the patient app, checker and AgentLens; `pharmacy-kit/build.js` for the pharmacy hosts). Redirects come from `_redirects`, which Pages reads the same way as Netlify. Pages serves `/page.html` at `/page` (a 308 redirect), so a header rule for an exact `.html` path is written for both.

Never deploy `tests/` (the malicious fixture pharmacy lives there) or `router/.dev.vars`.

## 2. The worker (router and hold service)

It must answer at `https://ml-router.medicinelink.workers.dev`. That needs your Cloudflare workers subdomain to be `medicinelink`. If it is not, change these to the new address:

- `llm_router.base_url` in every `agent-manifest.json` (for the pharmacies, change `pharmacy-kit/template/` and rebuild);
- `holds_api` in `patient-app/config.json` and `pharmacy-kit/template/config.json`;
- the `connect-src` in `patient-app/netlify.toml`, `checker/netlify.toml` and the hosting sites' `netlify.toml` (written by `pharmacy-kit/build.js`);
- the `--own-origin` list in `package.json`;
- `LIVE_TO_LOCAL` in `dev-server.mjs`.

### KV setup

Hold requests, published stock and the hold service's own small counters use one KV namespace, bound as `RL_KV` (the model route's counters use D1, below). In `router/`:

```
npx wrangler kv namespace create RL_KV
```

Put the printed id in `router/wrangler.toml`, under `[[kv_namespaces]]`, in the `id` field (it is now `REPLACE_WITH_KV_NAMESPACE_ID`). Then deploy:

```
npx wrangler deploy
```

Hold requests delete themselves after 24 hours (`expirationTtl`), so there is nothing to clean up.

### D1 setup (model-route counters)

The model route keeps its counters (the per-visitor and daily limits, and each provider's daily cap) in a small D1 database, bound as `COUNTERS`. In `router/`:

```
npx wrangler d1 create ml-counters
```

Put the printed `database_id` in `router/wrangler.toml`, under `[[d1_databases]]` (it is now `REPLACE_WITH_D1_DATABASE_ID`). The table is created on first use; no migration step.

**Why D1 and not KV.** On the Workers Free plan, KV allows 1,000 writes a day and D1 allows 100,000 rows written a day. One model call updates about four counters, and one search is about 12–20 model calls, so KV would run out after roughly 15 searches, and the hold service (which also writes to KV) would stop working with it. Without the D1 binding the counters fall back to KV. If the counter store fails for any reason, the route still answers: a broken counter never turns a visitor, or the official checker, away.

KV is left for hold requests and published stock: a hold costs about 3 writes and an answer about 2.

### Daily limits (protecting the free allowance)

The official Stage 1 check sends one real model request through this router during judging. If heavy use has spent the day's free allowance by then, the site would fail. Two limits prevent that (`router/src/limits.js`):

| Variable (`[vars]` in `wrangler.toml`) | Default | What it does |
|---|---|---|
| `IP_DAILY_REQUESTS` | 120 | Model requests per visitor (IP address) per day, about 6–10 searches. After that the visitor gets a normal chat reply: "You have used MedicineLink a lot today. Please try again tomorrow." |
| `GLOBAL_RESERVE_FRACTION` | 0.15 | The last 15% of the day's combined free allowance is kept in reserve. Past that point, only visitors whose requests today all came from the reserve are served; others get "MedicineLink has had a very busy day. Please try again tomorrow." |
| `RESERVE_VISITOR_REQUESTS` | 20 | How much of the reserve one new visitor may use: one search, or the checker's one request. |
| `GLOBAL_DAILY_REQUESTS` | worked out | The combined free allowance. By default, the sum of the daily caps of the free providers this deployment can use (those with their secret or binding set); the paid model never counts. Set it to override. |
| `IP_REQUESTS_PER_HOUR` | 150 | The older hourly limit per visitor, still in place. |

Both daily limits answer with HTTP 200 and an ordinary assistant message, as the busy reply does. The checker counts a 429 or 5xx as "no answer", so a refusal must not be one.

**No IP addresses are stored.** Each is turned into a short SHA-256 hash of a salt, the day and the address, and only that hash is used as a key. Set the salt as a secret (`npx wrangler secret put IP_HASH_SALT`, any long random text you type yourself); without it the hash still changes every day. Every visitor counter expires after 24 hours. The hold service's PIN-lockout and rate counters use the same hash.

### Secrets (names only)

You type each value yourself, in `router/`: `npx wrangler secret put <NAME>`.

| Secret | What it is |
|---|---|
| `GROQ_API_KEY` | Groq free tier, tried first (three models). Free limits: 8,000 tokens a minute and about 100 calls a day per model. |
| `IP_HASH_SALT` | Optional. Any long random text: the salt for hashing visitor IP addresses (see Daily limits). |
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
  - the patient app may only read a hold's status;
  - the model route answers only MedicineLink's own seven sites (and localhost for development).
- **Bridge pages** (`/bridge/*` on the pharmacy hosts and the checker) have no `frame-ancestors`, so any agent site can load them in a hidden frame, as the agentic-web guide asks for shared reads. Their own CSP replaces the site-wide one there (`! Content-Security-Policy` in `_headers`). On the pharmacy hosts its `connect-src` allows only the worker, where a hold request is sent.
- **Who may call which action** (`callerOrigins` in each `bridge/bridge-actions.js`):
  - public reads (the checker's `check_registrations` and `find_product`, each pharmacy's stock and listing reads) are shared with every site (`"*"`);
  - the write, `request_hold`, accepts only the patient app (and localhost), and it opens in the pharmacy's own window, where the visitor confirms.
- **Partners we call.** `https://montbaga.github.io` (Agent Customs, the site safety check) is in the patient app's `allowed_peers`, `peer_policy.partners` and CSP `frame-src` (for its bridge frame only).
- **Public files.** `agent-manifest.json`, the network file, `stock.json`, `profile.json`, `links.json` and `config.json` send `Access-Control-Allow-Origin: *`, because they are public by design.
- **The patient app's CSP** allows the pharmacy and checker bridge frames, Agent Customs' bridge frame, the worker and the model providers (`connect-src https:`, needed for a judge's own key).
- **Localhost entries.** The allow-lists also include `localhost` origins for development. They are harmless on the live https sites.

## 4. After deploying

1. Open https://medicinelink.pages.dev and run through `audit/TEST-TODAY.md` on the live sites.
2. Run the Stage 1 check against each live site, with a real model request:

   ```
   node ../agentic-web/conformance/check_site.mjs https://medicinelink.pages.dev/
   ```

   Do the same for each pharmacy and the checker. Every site must PASS. `npm run conformance:live` runs them all.
3. Replace the placeholder links in the README's "Try it in 60 seconds" section.

## 5. Keep-live window

The judging period is 11–18 January 2027. Keep every site and the worker live **until at least 25 January 2027**, and do not change provider keys or PINs during that time. The Cloudflare Pages and Workers free plans have no expiry. Just do not delete the sites, and keep an eye on the provider's spend cap.
