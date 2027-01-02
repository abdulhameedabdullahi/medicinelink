# MedicineLink

**Your usual chemist is out? Find who has it, and get it held.**

> A man refilling his father's blood-pressure medicine, the week his usual chemist runs out, can't find who has it without calling around, because pharmacies won't list stock on platforms that take a cut and expose prices to competitors.

MedicineLink is for that man, and for independent pharmacies in Nigeria that want to be found without giving their stock list to a marketplace. Each pharmacy keeps its own small website with its own agents. The patient's browser asks the pharmacies near them directly, one by one, with the patient's consent. The job is finished when the pharmacist taps **Yes, hold it** and the patient sees **"Held for you until 5:00 pm"**.

The demo has **20 pharmacies in 4 places**: Abuja (FCT), Kano, Kaduna and Lagos, five in each. All pharmacies, street addresses, phone numbers, stock levels and prices are **sample data**, made up and labelled as such. The areas are real places. Medicine names and registration numbers come from a real snapshot of the NAFDAC public register (16 July 2026).

---

## Try it in 60 seconds

| | Live address |
|---|---|
| Patient app | https://medicinelink.pages.dev |
| Pharmacies in Abuja (FCT) | https://ml-pharmacies-abuja.pages.dev |
| Pharmacies in Kano | https://ml-pharmacies-kano.pages.dev |
| Pharmacies in Kaduna | https://ml-pharmacies-kaduna.pages.dev |
| Pharmacies in Lagos | https://ml-pharmacies-lagos.pages.dev |
| NAFDAC register checker | https://ml-checker.pages.dev |
| AgentLens (site inspector) | https://ml-agentlens.pages.dev |

**As a patient**

1. Open the patient app. A short guide shows on the first visit (skip it, or read the three cards).
2. Pick your place (Kano is chosen first) and, if you like, your area.
3. Tap the example **Amlodipine 5 mg**. One tap searches.
4. Allow each pharmacy when asked: each card names one pharmacy and its own web address. "Allow all pharmacies in Kano for this search" saves taps. Nothing is sent to a pharmacy until you allow it.
5. Results say **"Asked 5 pharmacies in Kano"**, in order: **Has it**, **Few left**, **Not today**. Tap **Ask to hold** on one that has it.
6. Enter a first name, how many packs and a pick-up time. The pharmacy's own site opens and asks you to confirm.
7. The progress shows **Requested → Waiting for pharmacist**. Now be the pharmacist (below), then come back: **"Held for you until …"**.
8. Tap **How we got this** under the results. This is AGENT mode: the step-by-step trace of every site asked, every consent, every model call, and every reply checked against the pharmacy's own published stock file.
9. Each result card has a **Site safety check** row. Tap **Check this pharmacy's site** to ask Agent Customs (another team's site) to inspect that pharmacy's agent files. You are asked first, and only the site's address is sent. It runs by itself for a pharmacy site that is not one of ours.

**As a pharmacist**

1. Switch **View as: Pharmacist** in the header and pick the pharmacy (the one you asked is first). Its dashboard opens in a new tab with the demo PIN filled in.
2. **Requests**: tap **Yes, hold it** (change the time if you want) or **No**.
3. **Update stock**: download the Excel or CSV template, change a quantity, drop the file back, check the preview, press **Publish**. The patient's next search uses the new list. **Go back to the original demo stock** undoes it.
4. **My listing**: change hours, phone or colour and see the preview.
5. On the pharmacy's own page, ask its assistant: "How many medicines do you have?", "Do you have paracetamool?", "When do you open?", "Hold 2 for me till 5pm".

### For judges

- **Live sites.** Patient app https://medicinelink.pages.dev, the registration checker https://ml-checker.pages.dev, and the pharmacies at https://ml-pharmacies-abuja.pages.dev, https://ml-pharmacies-kano.pages.dev, https://ml-pharmacies-kaduna.pages.dev and https://ml-pharmacies-lagos.pages.dev (one folder per pharmacy, for example `/fatimas-chemist/`). Free to use with no sign-up, and they stay live until at least **25 January 2027** (judging ends 18 January).
- **What is sample data, and what is real.** Every pharmacy is a demo, shown as "Name (demo)": its name, street address, phone numbers, stock levels, prices and PIN are made up. The areas are real neighbourhoods, with approximate coordinates. The medicine names and NAFDAC registration numbers are real: a snapshot of the NAFDAC Greenbook public register taken on **16 July 2026**, **10,831 products** (`checker/data/register.json`).
- **Demo PINs** are in the table below, and in [docs/DEPLOY.md](docs/DEPLOY.md). Each pharmacy's dashboard also fills its PIN in for you.
- **Your own key, if you want.** The sites pay for their model, so no key is needed. The hidden page **`/judges.html`** on the patient app lets you use your own provider key instead; it goes from your browser straight to the provider, never through our router.
- **Persona switch.** "View as: Patient | Pharmacist" is in the header of every page, labelled, with a one-line hint on the first visit.
- **Demo PINs** (sample pharmacies only; already filled in on each dashboard and labelled "Sample data"):

  | Place | Pharmacy | Area | PIN |
  |---|---|---|---|
  | Abuja (FCT) | Wuse Corner Pharmacy | Wuse | `961336` |
  | Abuja (FCT) | Garki Daybreak Pharmacy (24 hours) | Garki | `882780` |
  | Abuja (FCT) | Maitama Lantern Chemist | Maitama | `722805` |
  | Abuja (FCT) | Gwarinpa Hillside Pharmacy | Gwarinpa | `363804` |
  | Abuja (FCT) | Kubwa Kindred Chemist | Kubwa | `333624` |
  | Kano | Al-Hasan Pharmacy | Sabon Gari | `482193` |
  | Kano | Fatima's Chemist | Nasarawa | `593204` |
  | Kano | Unity Pharmacy | Kofar Nassarawa | `604315` |
  | Kano | Tarauni Care Chemist (24 hours) | Tarauni | `377508` |
  | Kano | Gyadi-Gyadi Family Pharmacy | Gyadi-Gyadi | `591456` |
  | Kaduna | Barnawa Mercy Chemist | Barnawa | `542617` |
  | Kaduna | Malali Riverside Pharmacy | Malali | `462906` |
  | Kaduna | Kawo Junction Pharmacy (24 hours) | Kawo | `246583` |
  | Kaduna | Ungwan Rimi Neighbourhood Chemist | Ungwan Rimi | `771772` |
  | Kaduna | Sabon Tasha Dawn Pharmacy | Sabon Tasha | `163354` |
  | Lagos | Yaba Lagoon Pharmacy | Yaba | `446408` |
  | Lagos | Ikeja Crossroads Chemist (24 hours) | Ikeja | `240480` |
  | Lagos | Surulere Palmview Pharmacy | Surulere | `457399` |
  | Lagos | Lekki Seabreeze Pharmacy | Lekki | `970397` |
  | Lagos | Ikorodu Market Chemist | Ikorodu | `942312` |

- **Daily limits.** To keep the free model allowance for everyone, one visitor can make about 120 model requests a day (6 to 10 searches), and the last 15% of each day's allowance is kept for visitors who are new that day. See [docs/DEPLOY.md](docs/DEPLOY.md#daily-limits-protecting-the-free-allowance).
- **Things to try:** tap **No** on a request ("Not available — try …"), open **How we got this** under the results for the step-by-step trace, ask "What can I take instead?" (you are referred to a pharmacist or doctor), or pick an area where nobody has it ("None of the 5 pharmacies near you has it today. Try another area.").
- A step-by-step checklist is in [audit/TEST-TODAY.md](audit/TEST-TODAY.md).

---

## How it works

Every pharmacy is a separate agent site at its own base path (`ml-pharmacies-kano.pages.dev/fatimas-chemist/`), with its own published agent files (`agent-manifest.json`, a network file, `stock.json`, `profile.json`). Five pharmacies share each place's hosting site, as the spec allows for separate base paths. The patient app is the coordinator. All agent work runs in the patient's browser, using the agentic-web runtime.

```
                       Patient's browser  (medicinelink.pages.dev)
                       ┌──────────────────────────────────────────────┐
  "Amlodipine 5 mg" ─▶ │ coordinator agent   place: Kano, area: optional │
                       │   asks consent before each pharmacy ──────────┼──▶ consent card (name + address)
                       └──┬────────┬────────┬────────┬────────┬───────┬┘
                          │        │        │        │        │       │   up to 6 calls, 1 per pharmacy
                     pharmacy_1 … pharmacy_5: the place's five pharmacies, nearest first  NAFDAC checker
                     ┌────▼───────────────────────────────────────▼┐     ┌────────────────┐
                     │ each: stock_desk (get_stock, stock_summary,  │     │ checker_desk   │
                     │       get_store_info) → hold_desk            │     └────────────────┘
                     │       (request_hold, confirmed on its site)  │
                     └────┬─────────────────────────────────────────┘
                          ▼
          ┌──────────────────────────────────────┐        ┌──────────────────────────────────┐
          │ Cloudflare Worker                     │◀───────│ Pharmacist dashboard (PIN)        │
          │  /api/v1  model router                │        │ Requests · Update stock · Listing │
          │  /api/holds  hold service (KV, 24 h)  │        └──────────────────────────────────┘
          │  /api/pharmacies/:id/stock|listing    │
          │           published stock (KV)        │
          └──────────────────────────────────────┘
                          ▲ patient polls hold status by unguessable id
```

- **Two agents per pharmacy.** `stock_desk` answers stock, summary and store questions and hands hold requests to `hold_desk`, which calls the write action. This is the spec's two-agent network (§6).
- **The patient's place.** The patient picks Abuja (FCT), Kano, Kaduna or Lagos and optionally an area (kept in their browser). Before each search the page binds the network's five pharmacy slots to that place's pharmacies, nearest first.
- **Consent per pharmacy.** The page asks before contacting each pharmacy, by name and address, since five share a hosting site. "Allow all pharmacies in Kano for this search" is offered; "Don't allow" skips that pharmacy and the others still answer.
- **Published stock.** A pharmacist's upload is checked row by row in their browser, then stored by the worker (PIN-protected). The pharmacy's stock actions and the patient's checks read it first, and fall back to the site's own `stock.json`.
- **The pharmacy chat.** Stock answers show as cards built from the tool's data. A reply guard replaces any model sentence with JSON, code, more than 60 words, or names and numbers that are not in the data, and notes "Reply corrected" in the trace.
- **The hold flow.** The patient's first name travels as private context (`sly_data`), never in a model prompt. The pharmacy's own origin asks the patient to confirm the irreversible write, then files the request with the hold service. The pharmacist answers on the dashboard's Requests tab. The patient's page polls every few seconds until it reads **Held for you until …** or **Not available — try …**. Requests delete themselves after 24 hours.
- **The file wins.** Each result is checked against the pharmacy's own published `stock.json` before it is shown. Availability, price and update time come from the file, never from a model's wording.
- **Publisher-funded model router.** The browser calls our Worker, which adds the provider key on its side and fails over an OpenRouter free model → a paid OpenRouter model → three Groq free-tier models (no Gemini free tier: its terms let Google use prompts). OpenRouter calls only go to hosts that don't keep prompts. Visitors never need a key.
- **Pharmacy privacy.** Each pharmacy chooses whether to show quantities and prices, so competitors don't see them.

## Call us from your site

Other teams' agents can call our NAFDAC register checker (`https://ml-checker.pages.dev/nafdac_checker`) and each demo pharmacy, read-only, with the visitor's consent. Network URLs, a copy-paste example for `allowed_peers` and `tools`, the consent text, and the limits are in **[docs/CALL-US.md](docs/CALL-US.md)**.

## Partners: who we call

**[Agent Customs](https://montbaga.github.io/agent-customs/)**, another challenge team's site,
is our site safety check. It inspects a pharmacy site's public agent files for spec
conformance, hidden or harmful instructions, and the sites it can reach.

- **Where you see it.** Each result card has a "Site safety check" row, with a "Check this pharmacy's site" button. The result is in plain words: "No problems found", "Problems found: ..." or "Check unavailable right now".
- **When it runs.** Only when the visitor taps that button, or once they open the AGENT trace. It also runs automatically before MedicineLink asks a pharmacy site that is not one of our declared partners (a future real pharmacy). It never runs on every search of our 20 demo pharmacies. Each site is checked at most once per visit, and a result is kept for 24 hours in the browser.
- **Asked first.** A card asks: "Ask Agent Customs (another team's site) to check this pharmacy's website for safety problems?", then says "We'll send only the website address" and shows it.
- **What is sent:** only the pharmacy's public network URL, for example `https://ml-pharmacies-kano.pages.dev/fatimas-chemist/pharmacy`. Never the search, a name, a phone number, a medicine, a place or a hold id.
- **How.** Agent Customs' shared read `inspect_agent_network` is called through its action bridge (`patient-app/js/trust-check.js`). It is rule-based: no model runs, and our router pays nothing. In AGENT mode a second button, "Ask Agent Customs' assistant", goes the way the guide describes. Our `site_safety` agent lists Agent Customs' network in its `tools`, so its assistant runs in the visitor's browser on MedicineLink's AI. That is about 6 model calls and 15 s. `site_safety` passes no private data on.
- **What it changes.** A flagged site (HOLD or DENIED) gets a visible warning on its card. MedicineLink asks it only on a warning card, where "allow all" and "this visit" are not offered, and a hold there needs a go-ahead. CLEARED changes nothing. It unlocks nothing: our own checks (consent per pharmacy, the file check, injection flags, limits) always run.
- **If it is slow or down.** It waits 8 s at most, then says "Check unavailable right now". Search and hold work as usual.
- **Its reply is data.** Each reply is checked against the shape we accept: verdict, matching address, length limits. Only Agent Customs' own short finding titles are shown, never the text it quotes from the inspected site. Anything that looks like an instruction is flagged in the trace and ignored.
- **In AGENT mode** the trace shows "Another team: Agent Customs (montbaga.github.io)", exactly what was sent, and what came back.

We looked for a reminder partner (for "Remind me before the hold ends"). No challenge entry
offers reminders to other sites today, so there is none.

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

**Latest results (2 Jan 2027, agentic-web `e6dff3d`).** Local (`npm run conformance`, scripted model): 49/49 PASS, with build and partner checks on all 22 networks. Live (`npm run check:live`, one real model request per site): the morning run after the move to Cloudflare Pages passed all six sites with 0 warnings (`audit/live-check-2027-01-02.txt`). The final run after the clean-up (`audit/live-check-final.txt`) passed the patient app (1 warning: no real request in its real-request visit, after 3 visits) and the four pharmacies. The checker FAILed `page.runs`: on a slow connection its chat panel appeared after the check had already chosen how to drive the page. A scripted re-check of the checker straight after passed (`audit/live-check-final-checker-scripted.txt`).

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
| 8011–8014 | The four pharmacy hosting sites (Abuja, Kano, Kaduna, Lagos), five pharmacies each at `/<slug>/` |
| 8004 | NAFDAC register checker |
| 8005 | AgentLens web inspector |
| 8006 | Pharmacy Kit landing page |
| 8787 | Worker: model router and hold service |

For a real model, put a provider key in `router/.dev.vars` (git-ignored), for example `GROQ_API_KEY=...`; for Workers AI run `npx wrangler login` in `router/` and start with `WORKERS_AI=1`. Without a key, use the scripted test model:

```
node tests/mock-model.mjs 8799
ROUTER_LOCAL=http://localhost:8799 npm run dev:all
```

The demo pharmacies are generated: `node scripts/generate-demo-pharmacies.mjs` writes `pharmacy-kit/places/<place>/<slug>/` (`--check` tells you if they are out of date), and `node pharmacy-kit/build.js` builds `pharmacy-kit/hosts/<place>/`.

## Tests

```
npm test                                   # unit tests (hold API, published stock, chat, router, injection, builds, …)
npm run agentlens:ci                       # AgentLens checks on the patient app, checker and one pharmacy per place
node tests/browser/hold-e2e.mjs            # whole story in Chrome: patient + pharmacist contexts
node tests/browser/hold-e2e.mjs --evil     # same, with the malicious fixture pharmacy
npm run conformance                        # the official Stage 1 checks (build and partner checks on all 22 networks; page check on one pharmacy per place)
node tests/browser/chat-check.mjs --models chain:groq   # the pharmacy chat questions on real free models
npm run check:live                         # the official Stage 1 check on the LIVE sites, one PASS/FAIL line each (--files-only: no model use)
```

The browser tests use `playwright-core` with an installed Chrome (`CHROME_PATH` to override).

## Deploy

Seven static sites on Cloudflare Pages (patient app, four pharmacy hosting sites, checker, AgentLens) and one Cloudflare Worker with a KV namespace (holds, published stock) and a D1 database (model-route counters). Site names, KV setup, the secrets list (names only), CORS and frame rules and the keep-live window (through at least 25 January 2027) are in **[docs/DEPLOY.md](docs/DEPLOY.md)**.

## Honest limits

- **The pharmacies are demos.** All 20 pharmacies, with their addresses, phone numbers, stock and prices, are sample data, generated by `scripts/generate-demo-pharmacies.mjs`. No real pharmacy has joined yet. Coordinates are approximate, per area.
- **The register is a snapshot.** `checker/data/register.json` holds 10,831 products from the NAFDAC public register, collected via Drug Check on 16 July 2026. Every stocked product uses a real registration number from it. Changes NAFDAC made after that date are not shown.
- **Registration is not a genuine pack.** Being on the register says a product is registered. It says nothing about where a particular pack came from. MedicineLink never says "verified" or "genuine".
- **Stock is only as fresh as the pharmacist's last update.** Every row shows "Stock updated [time ago] by the pharmacy". A published upload says "Last updated: just now".
- **No medical advice.** MedicineLink does not diagnose, suggest doses or suggest substitutes. A different strength is shown as "Not listed", with a note to ask a pharmacist; it is never offered as a swap and cannot be held.
- **Five pharmacies per search.** A search asks the five pharmacies in the chosen place, nearest first, plus the checker: six partner calls (the runtime default is four; MedicineLink raises it and paces model calls for free-tier limits).
- **The PIN is simple.** A per-pharmacy PIN protects each dashboard in the demo, and the demo PINs are public. A real rollout would need proper pharmacist accounts.

## Folders

| Folder | What it is |
|---|---|
| [`patient-app/`](patient-app/README.md) | The patient app: search, results, hold, coordinator agent |
| [`pharmacy-kit/`](pharmacy-kit/README.md) | Turns a stock list into a pharmacy agent site; the 20 demo pharmacies (`places/`) and their four hosting sites (`hosts/`) |
| [`checker/`](checker/README.md) | NAFDAC register checker site and agent |
| [`agentlens/`](agentlens/README.md) | Inspector for agentic sites (CLI and web) |
| [`router/`](router/README.md) | Cloudflare Worker: model router and hold service |
| [`shared/`](shared/README.md) | Brand tokens, wording rules, schemas shared by every site |
| `scripts/` | Build, copy, header, conformance and live-check scripts |
| `tests/` | Unit tests (`npm test`), browser tests (`tests/browser/`) and the malicious fixture pharmacy (`tests/fixtures/evil-pharmacy`) |
| [`docs/`](docs/DEPLOY.md) | Deploying, security, and how other sites can call us |
| `audit/` | Evidence: conformance and live-check output, end-to-end results, screenshots, model checks, partner research, the clean-up list and the audits |

## Credits and licences

- MedicineLink: Apache License 2.0, see [LICENSE](LICENSE).
- [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) browser runtime and build scripts by Cognizant AI Labs: Apache License 2.0 (`runtime/LICENSE.txt` in each site). Copied into each site's `runtime/` folder with a few small changes, each marked `MedicineLink patch` in the code: the cookie patch in `byok.js`, higher call limits for a five-pharmacy search (`engine.js`), and no emoji in the chat panel (`ui.js`).
- Fonts: Plus Jakarta Sans, Public Sans, IBM Plex Mono, JetBrains Mono and Space Grotesk, self-hosted from [Fontsource](https://fontsource.org): SIL Open Font License 1.1. Each font's licence is in `brand/fonts/OFL-<font>.txt`.
- [Leaflet](https://leafletjs.com) (BSD-2-Clause) was used by an earlier map page. The map was removed, and Leaflet is no longer shipped.
- [Agent Customs](https://montbaga.github.io/agent-customs/), another challenge team's site, runs our site safety check (see Partners). We call its public shared read; none of its code is copied here.
- Register data: NAFDAC Greenbook public register, used for information only; check the terms at the source. Snapshot of 16 July 2026 (10,831 products), taken from the data of Drug Check, an earlier project.

## What's new during the challenge

The challenge window opened on 11 November 2026. **Drug Check**, an earlier project, existed before that date; MedicineLink reuses only its data (the NAFDAC register snapshot), none of its code. Everything else was built from 9 December 2026 onwards. Dates are commit dates from the git history:

- **9–12 Dec:** first commit (9 Dec); the agentic-web Profile 0.2 layer; three pharmacy sites built from a template, with privacy controls; the publisher-funded model router, with no key in any page; the NAFDAC checker as an agentic site; result cards; AgentLens and its CI check; browser tests.
- **15–18 Dec:** the brand (CARE and AGENT modes) across all sites; every patient screen; consent per site; the agent trace drawer; the official Stage 1 conformance runner and CI; key-leak tests (a visitor's key never reaches our server).
- **26 Dec:** Apache-2.0 LICENSE; the glass design layer.
- **27 Dec:** scope locked to the one refill story; key settings moved to the hidden `judges.html`; a multi-provider router.
- **29 Dec:** the hold flow from start to finish (ask to hold, confirm on the pharmacy's own site, the pharmacist's Requests screen, "Held for you until"); PINs and 24-hour deletion; a malicious test pharmacy with injection tests; SECURITY.md and DEPLOY.md. The real NAFDAC register snapshot replaced the sample register, and all demo contact details became clearly fictional.
- **30 Dec:** the router's provider chain from live tests (Groq, Cloudflare Workers AI, OpenRouter free, paid only with credit); half the model tokens per search; a live model check.
- **1 Jan:** the site safety check by Agent Customs (another team): a "Site safety check" row on each result card, automatic for unknown pharmacy sites, and Agent Customs' assistant reachable through our `site_safety` agent.
- **1 Jan:** 20 demo pharmacies in 4 places, each with its own agent network, chat assistant and pharmacist dashboard (Requests, Update stock with publish, My listing); place picker; first-visit guide and How it works; chat answers built from the pharmacy's own data, with a reply guard; a time limit on every model call. Later the same day: daily limits that protect the free allowance, "(demo)" after every pharmacy name, and a live Stage 1 check script (`npm run check:live`).
- **2 Jan:** live. The worker at `ml-router.medicinelink.workers.dev`; the seven sites on Cloudflare Pages (`*.pages.dev`) rather than Netlify, whose free credits would have run out during judging. Each site's `_headers` carries the same headers as its `netlify.toml`.
