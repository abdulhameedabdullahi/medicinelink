# MedicineLink

**Your usual chemist is out? Find who has it, and get it held.**

> A man refilling his father's blood-pressure medicine, the week his usual chemist runs out, can't find who has it without calling around, because pharmacies won't list stock on platforms that take a cut and expose prices to competitors.

MedicineLink is for that man, and for pharmacies in Kano, Nigeria that want to be found without giving their stock list to a marketplace. Each pharmacy keeps its own small website with its own agent. The patient's browser asks each one directly, with the patient's consent. The job is finished when the pharmacist taps **Yes, hold it** and the patient sees **"Held for you until 6:00 pm"**.

All pharmacies, stock, prices, addresses and phone numbers in this repository are **sample data**. Registration badges come from a real snapshot of the NAFDAC public register (collected via Drug Check, 16 July 2026).

---

## Try it in 60 seconds

| | Live address (placeholder until deploy) |
|---|---|
| Patient app | https://medicinelink.netlify.app |
| Al-Hasan Pharmacy (sample) | https://ml-pharmacy-1.netlify.app |
| Fatima's Chemist (sample) | https://ml-pharmacy-2.netlify.app |
| Unity Pharmacy (sample) | https://ml-pharmacy-3.netlify.app |
| NAFDAC register checker | https://ml-checker.netlify.app |
| AgentLens (site inspector) | https://ml-agentlens.netlify.app |

1. Open the patient app and tap the example **Amlodipine 5 mg**, then **Search**.
2. Allow each pharmacy when asked. Nothing is sent to a site until you allow it.
3. Results come in order: **Has it**, then **Few left**, then **Not today**. Tap **Ask to hold** on a pharmacy that has it.
4. Enter a first name, how many packs and a pick-up time. The pharmacy's own site opens and asks you to confirm.
5. Switch **View as: Pharmacist** in the header, open that pharmacy's Requests screen and tap **Yes, hold it**.
6. Back in the patient view: **"Held for you until …"**.

### For judges

- **Persona switch.** "View as: Patient | Pharmacist" is in the patient-app header and clearly labelled. Pharmacist view opens the Requests screen of a demo pharmacy in a new tab, like a second phone.
- **Demo PINs** (sample pharmacies only; already filled in on the Requests screen and labelled "Sample data"):

  | Pharmacy | PIN |
  |---|---|
  | Al-Hasan Pharmacy | 482193 |
  | Fatima's Chemist | 593204 |
  | Unity Pharmacy | 604315 |

- **No key needed.** MedicineLink pays for the model through its own router. To try your own provider key instead, open the hidden page **`/judges.html`** on the patient app. Your key goes straight from your browser to the provider and never touches our servers. It is the only page with a key field.
- **Things to try:** tap **No** on the Requests screen ("Not available — try Unity Pharmacy"), open **How we got this** for the agent trace, or ask "What can I take instead?" (you are referred to a pharmacist or doctor).
- A step-by-step checklist is in [audit/TEST-TODAY.md](audit/TEST-TODAY.md).

---

## How it works

Every pharmacy is a separate website on its own origin, with its own published agent files (`agent-manifest.json`, a network file, `stock.json`, `profile.json`). The patient app is the coordinator. All agent work runs in the patient's browser, using the agentic-web runtime.

```
                       Patient's browser  (medicinelink.netlify.app)
                       ┌──────────────────────────────────────────┐
  "Amlodipine 5 mg" ─▶ │ coordinator agent                         │
                       │   asks consent before each site ──────────┼──▶ consent card
                       └──┬──────────┬──────────┬──────────┬───────┘
                          │          │          │          │   (max 4 calls, 1 per site)
                ┌─────────▼──┐ ┌─────▼──────┐ ┌─▼──────────┐ ┌▼──────────────┐
                │ Pharmacy 1 │ │ Pharmacy 2 │ │ Pharmacy 3 │ │ NAFDAC checker │
                │ front desk │ │ front desk │ │ front desk │ │ checker_desk   │
                │ ├stock_desk│ │ ├stock_desk│ │ ├stock_desk│ └────────────────┘
                │ └hold_desk │ │ └hold_desk │ │ └hold_desk │
                └─────┬──────┘ └────┬───────┘ └────────────┘
                      │  request_hold (confirmed on the pharmacy's own origin)
                      ▼
          ┌───────────────────────────────┐        ┌───────────────────────────┐
          │ Cloudflare Worker             │◀───────│ Pharmacist's Requests page │
          │  /api/v1  model router        │  PIN   │ Yes, hold it  /  No        │
          │  /api/holds  hold service (KV)│        └───────────────────────────┘
          └───────────────────────────────┘
                      ▲ patient polls status by unguessable id
```

- **Two agents per pharmacy.** Each pharmacy's front desk (`pharmacy_desk`) routes to `stock_desk` (stock lookups) or `hold_desk` (hold requests). This is the spec's two-agent network (§6).
- **Consent per site.** The runtime asks before the browser contacts each partner site. "Don't allow" skips that pharmacy; the others still answer.
- **The hold flow.** The patient's first name travels as private context (`sly_data`), never in a model prompt. The pharmacy's own origin asks the patient to confirm the irreversible write, then files the request with the hold service. The pharmacist answers on the Requests screen. The patient's page polls every few seconds until it reads **Held for you until …** or **Not available — try …**. Requests delete themselves after 24 hours.
- **The file wins.** Each result is checked against the pharmacy's own published `stock.json` before it is shown. Availability, price and update time come from the file, never from a model's wording.
- **Publisher-funded model router.** The browser calls our Worker, which adds the provider key on its side and fails over an OpenRouter free model → a paid OpenRouter model → three Groq free-tier models (no Gemini free tier: its terms let Google use prompts). OpenRouter calls only go to hosts that don't keep prompts. Visitors never need a key.
- **Pharmacy privacy.** Each pharmacy chooses whether to show quantities and prices, so competitors don't see them.

## Spec conformance

MedicineLink follows agentic-web MVP Profile 0.2. Run the official Stage 1 check (needs [cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) cloned at `../agentic-web`):

```
SAME_ORIGIN_MODEL=1 npm run dev:all                                     # in one terminal
node ../agentic-web/conformance/check_site.mjs http://localhost:8000/ --local-site
```

`--local-site` lets a page reach only its own address, the way a live site reaches its public router. `SAME_ORIGIN_MODEL=1` makes each local site serve the model route at its own port. (In PowerShell: `$env:SAME_ORIGIN_MODEL='1'; npm run dev:all`.)

Or check every site in one go (starts the dev server itself, writes reports to `audit/conformance/`):

```
npm run conformance           # build_network --check, check_partner, check_site on ports 8000–8004
npm run conformance:live      # the same against the deployed https sites
```

**Latest local result (29 Dec 2026, agentic-web `c108374`, scripted model):** `build_network --check` 5/5 PASS, `check_partner` 4/4 PASS, and `check_site.mjs` **PASS** on all five agent sites (patient app 8000, pharmacies 8001–8003, checker 8004). The live run with a real model request is pending deployment.

## Security

In short: consent before each site; private context is denied by default; visitors' keys never touch our server; replies from other sites are schema-checked and treated as data, with injected instructions flagged in the trace; call and time limits per search; hold requests hold the minimum data and delete themselves after 24 hours; AgentLens checks every site in CI; and the NAFDAC wording is honest. A malicious test pharmacy (`tests/fixtures/evil-pharmacy`) proves the injection defence in unit and browser tests.

Full details in plain English: **[docs/SECURITY.md](docs/SECURITY.md)**.

## Run locally

Needs Node.js 22 or later.

```
npm install
npm run dev:all
```

| Port | Site |
|---|---|
| 8000 | Patient app (coordinator) |
| 8001–8003 | The three sample pharmacies |
| 8004 | NAFDAC register checker |
| 8005 | AgentLens web inspector |
| 8006 | Pharmacy Kit landing page |
| 8787 | Worker: model router and hold service |

For a real model, put a provider key in `router/.dev.vars` (git-ignored), for example `GROQ_API_KEY=...`; for Workers AI run `npx wrangler login` in `router/` and start with `WORKERS_AI=1`. Without a key, use the scripted test model:

```
node tests/mock-model.mjs 8799
ROUTER_LOCAL=http://localhost:8799 npm run dev:all
```

After editing a pharmacy's `stock.csv` or `profile.json`, rebuild its site with `npm run build:pharmacies`.

## Tests

```
npm test                                   # unit tests (hold API, router, injection, register import, …)
npm run agentlens:ci                       # AgentLens checks on all five agent sites
node tests/browser/hold-e2e.mjs            # whole story in Chrome: patient + pharmacist contexts
node tests/browser/hold-e2e.mjs --evil     # same, with the malicious fixture pharmacy
npm run conformance                        # the official Stage 1 checks
```

The browser tests use `playwright-core` with an installed Chrome (`CHROME_PATH` to override).

## Deploy

Six static sites on Netlify and one Cloudflare Worker with a KV namespace. Site names, KV setup, the secrets list (names only), CORS and frame rules and the keep-live window (through at least 25 January 2027) are in **[docs/DEPLOY.md](docs/DEPLOY.md)**.

## Honest limits

- **The pharmacies are demos.** Al-Hasan Pharmacy, Fatima's Chemist and Unity Pharmacy, with their stock and prices, are sample data. No real pharmacy has joined yet.
- **The register is a snapshot.** `checker/data/register.json` holds 10,831 products from the NAFDAC public register, collected via Drug Check on 16 July 2026 (imported with `scripts/import-register.mjs`). Badges read "On the NAFDAC register (snapshot 16 Jul 2026)", "Registration expired on the NAFDAC register" or "Not found on the register". Changes NAFDAC made after that date are not shown. The sample pharmacies' stock uses real registration numbers, plus one expired case (Metformin 850 mg at Fatima's Chemist) and one not-found demo case (`A4-0000-DEMO`, Artesunate 50 mg at Unity Pharmacy).
- **Registration is not a genuine pack.** Being on the register says a product is registered. It says nothing about where a particular pack came from. MedicineLink never says "verified" or "genuine".
- **Stock is only as fresh as the pharmacist's last update.** Every row shows "Stock updated [time ago] by the pharmacy".
- **No medical advice.** MedicineLink does not diagnose, suggest doses or suggest substitutes. Those questions are referred to a pharmacist or doctor.
- **Call budget.** The runtime allows 4 partner calls per search. Three pharmacies plus the checker use them all; a fourth pharmacy would need a later version.
- **The PIN is simple.** A per-pharmacy PIN protects the Requests screen in the demo. A real rollout would need proper pharmacist accounts.

## Folders

| Folder | What it is |
|---|---|
| [`patient-app/`](patient-app/README.md) | The patient app: search, results, hold, coordinator agent |
| [`pharmacy-kit/`](pharmacy-kit/README.md) | Turns a stock list into a pharmacy agent site; the three sample pharmacies |
| [`checker/`](checker/README.md) | NAFDAC register checker site and agent |
| [`agentlens/`](agentlens/README.md) | Inspector for agentic sites (CLI and web) |
| [`router/`](router/README.md) | Cloudflare Worker: model router and hold service |
| [`shared/`](shared/README.md) | Brand tokens, wording rules, schemas shared by every site |

## Credits and licences

- MedicineLink: Apache License 2.0, see [LICENSE](LICENSE).
- [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) browser runtime and build scripts by Cognizant AI Labs: Apache-2.0. Copied unchanged into each site's `runtime/` folder (except the documented cookie patch in `byok.js`).
- Fonts: Plus Jakarta Sans, Public Sans, IBM Plex Mono, JetBrains Mono and Space Grotesk, via Fontsource: SIL Open Font License 1.1.
- [Leaflet](https://leafletjs.com): BSD-2-Clause (self-hosted; the map page is hidden in this version).
- Register data: the NAFDAC public register (Greenbook), collected via Drug Check, snapshot 16 July 2026.

## What's new since 11 November 2026

The whole project was built during the challenge window. The first commit is dated 9 December 2026. In order:

- **9–12 Dec:** the agentic-web Profile 0.2 layer; three pharmacy sites built from a template; the NAFDAC checker as an agentic site; the publisher-funded model router; AgentLens.
- **15–18 Dec:** brand kit v3 (CARE and AGENT modes); consent per site; the agent trace drawer; the official Stage 1 conformance runner and CI; key-leak tests (a visitor's key never reaches our server).
- **27 Dec:** scope locked to the one refill story. Key UI moved to the hidden `judges.html`; a 3-provider router (OpenRouter → Otari → Groq); a sample register and a tested importer for the real one.
- **29 Dec:** the hold flow from start to finish: two agents per pharmacy (`stock_desk` and `hold_desk`); confirmation before the write; the hold service with 24-hour deletion, rate limits and PINs; the pharmacist's Requests screen; the persona switch; a home page focused on refills; results with availability first; checks against each pharmacy's own file; a malicious fixture pharmacy with injection tests; and SECURITY.md, DEPLOY.md and this README.
- **29 Dec (later):** the real NAFDAC register snapshot (10,831 products, 16 July 2026) replaces the sample register; sample pharmacy stock now uses real registration numbers; all demo addresses and phone numbers are clearly fictional.
- **30 Dec:** router providers are now an OpenRouter free model (GLM 5.3), a paid OpenRouter model (Claude Haiku 5.5), then three Groq free-tier models (Otari dropped; no Gemini free tier). A short 429 moves on to the next provider and is retried only when all are busy. Live check: no model passed a full search on free tiers alone (audit/model-check/REPORT.md); the paid slot needs OpenRouter credit. OpenRouter calls deny hosts that keep prompts, and the router always picks the model. `tests/browser/model-check.mjs` checks each model on a real search.
- **30 Dec (free tiers):** provider order is now Groq → Cloudflare Workers AI (GLM 4.7 Flash, gpt-oss-120b; `env.AI`, no key) → OpenRouter free → OpenRouter paid only while credit exists. A search costs about half the model input it did (12 calls / ~12.4k tokens instead of 18 / ~26.3k, `audit/tokens/`): each pharmacy is one agent whose `get_stock` returns a small structured answer, instructions are shorter, unused CRUSE widgets are gone, the router caps max_tokens at 1,024, and the page spaces model calls to stay under per-minute limits within the 90 s budget. Rows name pharmacies by tool id (`pharmacy_1`), and the page maps renamed names back to the right pharmacy.
