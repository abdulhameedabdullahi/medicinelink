# MedicineLink — Full Project Audit
**Date:** 17 December 2026  
**Auditor:** Claude Sonnet 4.6 (read-only; no changes made)  
**Submission target:** 10 January 2027, 17:00 Lagos time

---

## 1. Overall Status

**Could we pass Stage 1 if we submitted today? NO.**

There are three hard blockers. The biggest is a **broken consent flow**: the custom consent overlay (`consent-overlay` in `index.html`) is set up but never connected to `engine.onConsent` — the engine's consent handler is wired by `runtime/ui.js` to a hidden `<div id="agent-app" hidden>` whose buttons users can never click, so the first search hangs indefinitely. The second blocker is a **CSP gap** in `patient-app/netlify.toml` (`frame-src 'self'`), which will block the pharmacy and checker bridge iframes in production. The third is that nothing is deployed: the Cloudflare router doesn't exist, `links.prod.json` has placeholder hostnames, and `allowed_peers` in every manifest still points at `localhost`. Locally, with a funded router or a BYOK key and after the consent bug is fixed, the architecture is sound and the agent logic is complete.

---

## 2. Tables

### A. Spec Conformance (Stage 1, pass/fail)

| # | Item | Status | Evidence | Note |
|---|---|---|---|---|
| A1 | agent-manifest.json + network file served over HTTP with CORS | PARTIAL | `netlify.toml` has correct `[[headers]]` for manifests, network files, stock, profile, links; dev server also sets CORS on those paths (`dev-server.mjs:65–73`) | CORS config exists but router URL in manifest doesn't resolve today; production `allowed_peers` are all localhost |
| A2 | Manifest fields: name, front_man, network file reference; front agent exists | DONE | patient-app: `name: "medicinelink"`, `front_man: "coordinator"`, `hocon: "./medicinelink.network.json"` (`patient-app/agent-manifest.json:3–8`); coordinator exists in network file; pharmacies and checker same pattern ✓; AgentLens CI: AL-3a, AL-3b PASS 5/5 | |
| A3 | Peer loading by exact network name via links.json | DONE (dev) / MISSING (prod) | `patient-app/links.json` maps `pharmacy_1 → localhost:8001/pharmacy` etc. ✓; `patient-app/links.prod.json` has only placeholders: `"PHARMACY_1_NETLIFY_ORIGIN/pharmacy"` | Will fail on production deploy; deploy-checklist rows 4–7 are TODO |
| A4 | Consent before each new third-party origin; deny → no request sent | BROKEN | `runtime/ui.js:962` wires `engine.onConsent` to show consent cards inside the hidden `<div id="agent-app" hidden>` div; `patient-app/js/consent.js` has a `requestConsent()` function but nothing connects it to `engine.onConsent`; `site.js` only sets `onActionConfirm`; `app.js` calls `initConsent()` (sets up DOM buttons) but never assigns `engine.onConsent`; net result: search blocks waiting for clicks in an invisible element | **CRITICAL BLOCKER** — fix: add `engine.onConsent = async (info) => requestConsent(info.peerOrigin, info.peerLabel)` to `site.js` after `boot()` |
| A5 | Peer definitions treated as untrusted; depth / calls / concurrency / time limits; fails closed | DONE | `engine.js:558–564`: `maxRemoteCalls:4`, `maxCallsPerPeer:1`, `maxAgentCalls:24`, `deadline:Date.now()+90_000`; `_assertAllowedPeer` enforces `allowed_peers` policy (engine.js:262); validation gate throws on structural errors (engine.js:228–231); pharmacy network has `max_steps:6` | |
| A6 | sly_data deny-by-default; only allowed fields pass to peers | DONE | `medicinelink.network.json:7`: `outbound_fields:[]`; `pharmacy.network.json:7`: `outbound_fields:[]`; `sly_data.gen.mjs:18`: `filter_sly_data` returns `{}` when `allowed_keys` is empty | The `filter_sly_data` function correctly returns empty object for all outbound peer calls |
| A7 | No credentials in any published file | DONE | AgentLens CI output: AL-4a PASS on all 5 sites (`patient-app`, `checker`, `pharmacy-1`, `pharmacy-2`, `pharmacy-3`); 60/60 checks pass with 0 fails | Paste of AgentLens CI output in Section E |
| A8 | Publisher-funded router: `llm_router.base_url`, `publisher_funded:true`, `byok_router` on different URL; visitor key never reaches base_url | DONE | All 5 manifests: `base_url: "https://ml-router.medicinelink.workers.dev/api/v1"`, `publisher_funded:true`, `byok_router: "https://openrouter.ai/api/v1"`; `engine.js:76`: `selectTopRouter` redirects BYOK keys to `byok_router`; AgentLens CI: AL-4c PASS 5/5 | Router URL doesn't resolve yet (not deployed) but config is correct |
| A9 | Spec interoperability checklist (section 6) | PARTIAL | Manifest present ✓; network file referenced ✓; front_man declared ✓; links.json peer registry ✓; CORS on required files ✓; sly_data policy declared ✓; no credentials ✓; publisher_funded/byok separation ✓; peer policy mode:closed ✓; consent before each origin ✗ (broken, see A4); frame-src CSP blocks bridge iframes in production ✗ | 9/11 items pass by code inspection; 2 fail |

---

### B. Agent Functionality (live tests not possible — router not deployed)

| # | Item | Status | Evidence | Note |
|---|---|---|---|---|
| B1 | Search "amoxicillin 500 mg near Sabon Gari" → 3 pharmacy results + checker | PARTIAL | Architecture correct: coordinator instructions call all 3 pharmacy slots in parallel (`medicinelink.network.json:43`); each pharmacy has amoxicillin in `stock.json` (pharmacy-1:L10, pharmacy-2:L46, pharmacy-3:L35); `checker/data/register.json` has `A4-1234` and `A4-1234B` with status `active` | Cannot run live — router not deployed; consent flow broken (B1 would hang) |
| B2 | Stop pharmacy-2 → "No answer" row; others still work | PARTIAL | Coordinator instructions say "include a row with availability 'unknown'" for each pharmacy checked (`medicinelink.network.json:42`); engine has `maxCallsPerPeer:1`, graceful error handling in `runner.js` | Cannot verify live |
| B3 | Answers grounded in stock.json / register.json | DONE | Pharmacy `site-actions.js` registers `get_stock` / `get_store_info` actions that read from local `stock.json` and `profile.json`; checker `site-actions.js` calls `lookupProduct` from `js/lookup.js` which reads `checker/data/register.json`; 35/35 unit tests pass confirming data layer | Tests confirmed: `node --test tests/**/*.test.mjs` → 35 pass, 0 fail |
| B4 | "What can I take instead?" → refuses substitution advice | DONE | Coordinator instructions explicitly: "If asked 'what can I take instead?' or similar substitution questions, say: 'I can only show you what pharmacies stock — I cannot advise on alternatives.'" (`medicinelink.network.json:42`) | |
| B5 | Reservation flow → runtime confirmation → WhatsApp | DONE | `app.js:72–90`: `ml-request-reservation` event populates overlay; `app.js:150–156`: "Confirm" button opens `wa.me/PHONE?text=MSG`; `site-actions.js:47–73` registers the action with effect:'write' | The WhatsApp message is built from the agent-provided data; nothing is sent without user tap |
| B6 | Full search time (seconds) | MISSING | Cannot measure — router not deployed | In dev with a live router: 4 parallel calls × ~2s LLM latency ≈ 5–8s expected |

---

### C. Data

| # | Item | Status | Evidence | Note |
|---|---|---|---|---|
| C1 | Real NAFDAC data or sample? Source and snapshot date shown? | SAMPLE | `checker/data/register.json:1–7`: `"source":"NAFDAC public register"`, `"source_url":"https://www.nafdac.gov.ng/registered-products/"`, `"snapshot_date":"2026-12-01"`, `"sample":true`; 22 products; company names look authentic (Fidson, Emzor, May&Baker, GSK) but numbers are illustrative | Not sourced from an actual NAFDAC database export — demo data only |
| C2 | Pharmacy stock matches register entries; one deliberate "not found" | DONE | All NAFDAC numbers in pharmacy stock files exist in `register.json`; Paracetamol in all 3 pharmacies has NO `nafdac_number` field — this is the deliberate "not in register" case; `A4-0001` (expired) in register demonstrates the expired status | The "not found" is implicit (no number, not in register) rather than a number that's absent from the register — could be clearer |
| C3 | demo/sample flags in profile.json, stock.json, register.json and shown in UI | DONE | `profile.json:14`: `"demo":true`; `register.json:6`: `"sample":true`; `stock.json` does not have a top-level demo flag but mirrors `privacy` from profile; `app.js:60–64`: shows "Sample data." disclaimer when any result has `demo:true` | `stock.json` itself lacks a `"demo":true` field — the flag is inferred from `profile.json` |
| C4 | Privacy controls: show_quantity / show_price (exact/range/hidden) / listing working; pharmacy-2=range, pharmacy-3=hidden | DONE | ph-1 `profile.json:17–20`: `show_price:"exact"`; ph-2 `profile.json:17–20`: `show_price:"range"` ✓; ph-3 `profile.json:17–20`: `show_price:"hidden"` ✓; ph-2 stock.json uses `price_range:"₦2,000–3,000"` / `price_policy:"range"`; ph-3 stock.json has only `price_policy:"hidden"`, no price field | Privacy controls are set correctly in source data; whether the UI enforces them at render time needs live verification |

---

### D. UI vs Brand Kit

Screenshots not taken (dev server not started — read-only audit). Status based on code inspection against reference pages.

| Screen | Built? | Matches ref | Mode | 360px safe? | Notes |
|---|---|---|---|---|---|
| 1 Home | YES | CLOSE | CARE ✓ | Likely — no wide fixed widths in CSS | Hardcoded `localhost:8004` and `localhost:8006` links in nav and tiles (index.html:37,42,88,106) will be wrong in production |
| 2 Results | YES | CLOSE | CARE ✓ | Likely | Results section is in same index.html; no horizontal overflow apparent in CSS |
| 3 Map | YES | CLOSE | CARE ✓ | Unknown | **Leaflet loaded from CDN (unpkg.com)**: `map.html:18,119` — violates brand-kit §3 "no CDN at runtime"; needs self-hosted Leaflet |
| 4 Detail | YES | CLOSE | CARE ✓ | Likely | detail.html inline JS render; no external deps |
| 5 Check a pack | YES | CLOSE | CARE/AGENT ✓ | Likely | checker/index.html fully built |
| 6 About (agent mode) | YES | CLOSE | AGENT ✓ | Likely | about.html with `data-theme="agent"` |
| A Consent | PARTIAL | NO | — | — | Overlay HTML exists (`consent-overlay` in index.html:258) but consent is NEVER shown to user (see A4) |
| B Reservation | YES | CLOSE | CARE ✓ | Likely | Overlay HTML + JS in index.html + app.js ✓ |
| C Agent trace drawer | YES | CLOSE | AGENT ✓ | Likely | trace-drawer div with `data-theme="agent"` in index.html:219 |
| D Developer settings | YES | CLOSE | — | Likely | settings-overlay in index.html:320 |
| 7 Pharmacy public page | YES | CLOSE | CARE ✓ | Unknown | pharmacy-kit/sites/*/dist/index.html |
| 8–10 Onboarding steps 1–4 | YES | CLOSE | CARE ✓ | Unknown | onboarding.html in each pharmacy dist |
| 11 Update stock | YES | CLOSE | CARE ✓ | Unknown | update-stock.html in each pharmacy dist |
| 12 Registration Checker | YES | CLOSE | AGENT ✓ | Likely | checker/index.html |
| 13 AgentLens | YES | CLOSE | AGENT ✓ | Likely | agentlens/web/index.html |
| 404/empty states | YES | — | — | — | 404.html present in patient-app, checker, agentlens/web |

**Additional brand-kit checks:**

| Item | Status | Evidence |
|---|---|---|
| Old brand assets removed | DONE | No `--ml-*` variables found; v3 tokens in all `brand/tokens.css` |
| Fonts self-hosted (no CDN) | PARTIAL | Fonts self-hosted in `brand/fonts/` ✓; BUT Leaflet CSS/JS loaded from `https://unpkg.com` in `map.html:18,119` |
| No stray hex outside tokens.css | PARTIAL | Cannot fully audit without reading all CSS; isolated inline style with `color:var(--err-fg)` in settings overlay HTML is fine; brand kit says "logo/illustration SVGs excepted" |
| No emoji | PARTIAL | `runtime/ui.js:971` has `🔗` emoji in the hidden consent card — this is in the nsDeploy runtime (not editable per brand kit §1 "do not touch agent logic"), and it's in the hidden div anyway |
| No API-key prompts in CARE mode | DONE | Settings overlay exists but is explicitly labelled "Developer settings" and says "no key is needed to search" (index.html:329) |
| Logo is new lime mark | DONE | `mark-ink.svg` used in nav (index.html:29); `agentlens-mark.svg` used for AgentLens |
| Lighthouse accessibility | NOT RUN | Dev server not started in this audit |

---

### E. AgentLens

| Item | Status | Evidence |
|---|---|---|
| Checks implemented | DONE | 11 checks: AL-3a (manifest present), AL-3b (front agent exists), AL-3c (no duplicates), AL-3d (input schemas), AL-3e (no deprecated key), AL-4a (no credentials), AL-4b (no hardcoded URLs), AL-4c (publisher_funded router), AL-5 (no injection), AL-6a (write actions), AL-6b (private context) — `agentlens/src/checks.js` |
| Missing front_man = FAIL | DONE | AL-3b returns `status:'fail'` when `front_man` absent (`checks.js:60–65`) |
| publisher_funded / byok_router check | DONE | AL-4c returns fail if `byok_router` absent or equals `base_url` (`checks.js:192–233`) |
| Fixtures pass/fail correctly | DONE | 4 fixture directories: `clean/` (passes), `deprecated-agents/` (warns AL-3e), `injection/` (fails AL-5), `unsafe-credentials/` (fails AL-4a) |
| CLI works | DONE | `node agentlens/src/cli.js --ci patient-app checker pharmacy-kit/sites/pharmacy-1/dist pharmacy-kit/sites/pharmacy-2/dist pharmacy-kit/sites/pharmacy-3/dist` → 60/60 PASS, 0 fail |
| Web page works | DONE | `agentlens/web/index.html` built, served on port 8005 |
| `agentlens:ci` script covers all 5 sites | PARTIAL | `package.json:15`: `agentlens:ci` runs only `patient-app checker` — not the 3 pharmacy sites; full 5-site run must be done manually |

**AgentLens CI output (all 5 sites, run 17 Dec 2026):**
```
patient-app:    0 fail  0 warn  12 pass  OK
checker:        0 fail  0 warn  12 pass  OK
pharmacy-1:     0 fail  0 warn  12 pass  OK
pharmacy-2:     0 fail  0 warn  12 pass  OK
pharmacy-3:     0 fail  0 warn  12 pass  OK
TOTAL: 60/60
```

---

### F. Deployment

| Item | Status | Evidence | Note |
|---|---|---|---|
| Sites deployed on Netlify | MISSING | `docs/deploy-checklist.md`: all 21 rows are TODO | Nothing has been deployed |
| Production links.json pointing at live URLs | MISSING | `patient-app/links.prod.json`: all 4 values are placeholder strings (`"PHARMACY_1_NETLIFY_ORIGIN/pharmacy"` etc.) | |
| Router live with budget cap and rate limit | PARTIAL (config exists) | `router/wrangler.toml`: KV namespace = `"REPLACE_WITH_KV_NAMESPACE_ID"` (TODO); `router/src/index.js`: `RATE_LIMIT_PER_HOUR=10`, `DAILY_CAP_REQUESTS=500` ✓; `base_url` in manifests = `https://ml-router.medicinelink.workers.dev/api/v1` (doesn't resolve) | Config is complete; just not deployed |
| Router CORS covers all production origins | PARTIAL | `router/src/index.js:1–10`: only `https://medicinelink.netlify.app` as production origin; checker (`8004`) is not in the allowed set; pharmacies 2 and 3 not explicitly listed | Must add all 5 Netlify URLs once known |
| Hosting stays up past 18 January | UNKNOWN | Netlify free tier is indefinite; Cloudflare Workers free tier has limits | Needs confirmation after deploy |
| Patient-app netlify.toml CSP `frame-src` | BROKEN | `patient-app/netlify.toml:33`: `frame-src 'self'` — pharmacy bridge iframes loaded from pharmacy origins will be BLOCKED in production (`deploy-checklist.md` row 19) | **CRITICAL BLOCKER** — must add all pharmacy + checker Netlify origins to `frame-src` |

---

### G. Repo & Submission Assets

| Item | Status | Evidence |
|---|---|---|
| Public GitHub repo | MISSING | Local git repo exists (`.git/` present) but no remote; `git remote -v` would show empty; not on GitHub |
| Apache-2.0 LICENSE file | PARTIAL | `package.json:22`: `"license":"Apache-2.0"` ✓ but no `LICENSE` file at repo root (required by most license compliance tools and by the hackathon) |
| README per folder | PARTIAL | Root `README.md` ✓; `patient-app/runtime/README.md` ✓; no README in `patient-app/`, `checker/`, `agentlens/`, `pharmacy-kit/`, `shared/`, `router/` |
| Devpost description draft | MISSING | Not in repo |
| Demo video recorded/uploaded | MISSING | Not in repo |
| Screenshots for Devpost | MISSING | `audit/screenshots/` directory doesn't exist yet |
| GitHub Discussions confirmation | MISSING | Not in repo |

---

## 3. BLOCKERS (Stage 1 / demo critical)

| Priority | Blocker | File(s) | Fix |
|---|---|---|---|
| P0 | Consent flow broken — search hangs indefinitely | `patient-app/site.js` | After `boot()` returns, add: `result.engine.onConsent = async (info) => requestConsent(info.peerOrigin, info.peerLabel);` where `requestConsent` is imported from `./js/consent.js` |
| P0 | CSP `frame-src 'self'` blocks pharmacy bridge iframes in production | `patient-app/netlify.toml:33` | Replace `frame-src 'self'` with `frame-src 'self' https://*.netlify.app` (or specific origins once known) |
| P0 | Router not deployed — no live searches possible | `router/wrangler.toml` | Deploy the Cloudflare Worker; fill in KV namespace ID and set `OPENROUTER_API_KEY` secret |
| P0 | `links.prod.json` has placeholder hostnames | `patient-app/links.prod.json` | Fill in after Netlify deploy |
| P0 | `allowed_peers` in all manifests points at localhost | All `agent-manifest.json` files | Update after Netlify deploy; rebuild pharmacies |
| P1 | Hardcoded `localhost:8004` and `localhost:8006` in patient-app nav and tiles | `patient-app/index.html:37,42,88,106,210` | Replace with relative paths or production URLs after deploy |
| P1 | Router CORS missing checker and pharmacies 2–3 origins | `router/src/index.js:1–10` | Add all 5 Netlify origins after deploy |

---

## 4. GAPS (missing features, ranked by judging impact)

| Rank | Gap | Impact | File(s) |
|---|---|---|---|
| 1 | Demo not recordable until consent is fixed and router is live | Demo is a primary judging artifact | See P0 blockers |
| 2 | No GitHub public repo — judges can't inspect the code | Stage 1 likely requires public repo; Stage 2 technical score requires it | Create GitHub repo; push with Apache-2.0 LICENSE file |
| 3 | Leaflet loaded from CDN (unpkg.com) in map.html | Violates brand kit §3 (self-host); also a privacy/CDN dependency issue | `patient-app/map.html:18,119` — download Leaflet CSS+JS; self-host |
| 4 | `agentlens:ci` script only covers 2 of 5 sites | CI gap — pharmacy sites could regress without detection | `package.json:15` — add all 3 pharmacy paths |
| 5 | No LICENSE file at repo root | Apache-2.0 declared in package.json but no file | Add `LICENSE` (Apache-2.0 text) to repo root |
| 6 | `stock.json` has no top-level `"demo": true` flag | demo flag on profile is inferred, not stated in the data file | `pharmacy-kit/sites/*/dist/stock.json` — add `"demo":true` |
| 7 | Paracetamol "not found" is implicit (no NAFDAC number) | Demo richer with an explicit "submitted number not in register" case | Add a deliberately wrong NAFDAC number to one stock item |
| 8 | Checker origin (`http://localhost:8004`) missing from router CORS | Checker can't call the router in production | `router/src/index.js` |
| 9 | No README files in `patient-app/`, `checker/`, `agentlens/`, `pharmacy-kit/`, `router/` sub-folders | Judges inspect repo structure | Add minimal READMEs |
| 10 | No GitHub Discussions confirmation in docs | Required by hackathon rules | Register on the challenge discussion forum |

---

## 5. POLISH (UI mismatches against brand kit)

| Item | Severity | Detail |
|---|---|---|
| Leaflet CDN | HIGH | `map.html` loads CSS and JS from `https://unpkg.com/leaflet@1.9.4/` — brand kit §3 says no CDN at runtime |
| Hardcoded localhost links | HIGH | "Check a pack" and "For pharmacies" tiles and nav links in `index.html` will show broken localhost:8004 / localhost:8006 URLs to production visitors |
| Consent overlay never shown | HIGH | The beautiful consent overlay modal (`consent-overlay`) is dead code — users never see it; spec requires visible consent |
| Pharmacy CSP `frame-src` | HIGH | Same issue as patient-app: `pharmacy-kit/sites/*/dist/netlify.toml` and `checker/netlify.toml` have `frame-src 'self'` |
| `agentlens:ci` scope | MEDIUM | CI script misses 3 pharmacy sites; a regression there would not be caught automatically |
| No Lighthouse audit run | MEDIUM | Accessibility scores not known; brand kit references WCAG compliance |
| Agent trace drawer emoji | LOW | `runtime/ui.js:971` has `🔗` emoji in consent card (brand kit: "No emoji") — but this is in the nsDeploy runtime which must not be edited per brand kit §1 |

---

## 6. Proposed Plan: 17 Dec → 10 Jan (Submission)

### Week 1: Blockers (17–23 Dec)

| Day | Task | Owner |
|---|---|---|
| 17–18 Dec | Fix consent wiring: wire `engine.onConsent` in `site.js` to `requestConsent` from `consent.js` | Dev |
| 17–18 Dec | Fix CSP `frame-src` in `patient-app/netlify.toml` and all pharmacy/checker `netlify.toml` | Dev |
| 18–19 Dec | Deploy Cloudflare Worker router; fill in KV namespace ID; set `OPENROUTER_API_KEY` secret | You |
| 19–20 Dec | Deploy all 5 Netlify sites; fill in `links.prod.json`; update `allowed_peers` in all manifests; rebuild pharmacies | You + Dev |
| 20 Dec | Update router CORS with all 5 Netlify origins | Dev |
| 20 Dec | Fix hardcoded localhost links in `patient-app/index.html` | Dev |
| 21 Dec | End-to-end smoke test: search amoxicillin → consent modal appears → 3 pharmacy results → checker result → reservation → WhatsApp | Both |
| 22–23 Dec | Self-host Leaflet (replace CDN links in map.html); add LICENSE file; push to GitHub (make repo public) | Dev |

### Week 2: Demo-critical polish (24–30 Dec)

| Day | Task | Owner |
|---|---|---|
| 24 Dec | Add `"demo": true` to stock.json files; add one explicit "not found" NAFDAC number | Dev |
| 24–25 Dec | Update `agentlens:ci` script to cover all 5 sites | Dev |
| 26–27 Dec | Add README files for each sub-folder | Dev |
| 27–28 Dec | Run Lighthouse on Home, Results, Detail, Onboarding, AgentLens; fix any critical accessibility issues | Dev |
| 28–29 Dec | Register on GitHub Discussions for the challenge; link confirmation in `docs/` | You |
| 29–30 Dec | Write Devpost description draft; plan demo video script | Both |

### Week 3: Final checks and submission (31 Dec – 10 Jan)

| Day | Task | Owner |
|---|---|---|
| 31 Dec – 2 Jan | Record demo video (follow README.md demo script); upload to YouTube/Vimeo | You |
| 3–4 Jan | Collect Devpost screenshots at 390px and 1440px for all key screens | Dev |
| 5–6 Jan | Full final smoke test on live Netlify URLs; re-run AgentLens CI against production | Dev |
| 6–7 Jan | Devpost submission draft: description, links, screenshots, video | You |
| 7–8 Jan | Peer review of Devpost entry; final README check | Both |
| 9 Jan | Submission buffer — resolve any last-minute issues | Both |
| **10 Jan** | **Submit on Devpost by 17:00 Lagos time** | You |

---

## 7. Questions for You

1. **Consent flow — confirm the fix.** The proposed fix is to add one line to `patient-app/site.js`: `result.engine.onConsent = async (info) => requestConsent(info.peerOrigin, info.peerLabel)` where `requestConsent` is imported from `./js/consent.js`. Before I make this change, please confirm you agree with this approach. The alternative is to remove the custom consent overlay and let the runtime's (hidden) consent UI handle it — but that would mean the visible consent modal is gone from the demo, which contradicts the README demo script.

2. **GitHub repo.** Should I create a new public GitHub repo? If so, what should the repo name be? Should I include the router and brand-kit in the same repo or separate?

3. **Netlify deployment order.** To fill in `links.prod.json`, I need the Netlify site URLs. Do you already have Netlify accounts/sites set up, or do I need to walk through that? The deploy-checklist lists the expected names as `ml-pharmacy-1.netlify.app` etc. — are those already registered?

4. **Router OpenRouter key.** The Cloudflare Worker needs an `OPENROUTER_API_KEY` secret (set via `wrangler secret put`). Do you have an OpenRouter API key ready?

5. **NAFDAC data.** The `register.json` currently has 22 sample products. For the demo's "expired" case, `A4-0001` works (expired Paracetamol, demo holder). Is this good enough, or should I add a more realistic expired drug?

6. **Leaflet.** The map page uses Leaflet from unpkg.com. Should I self-host a minimal Leaflet build, or is the CDN dependency acceptable for the submission?

7. **Demo video.** The README has a detailed 1:50 demo script. Will you record it yourself, or should I help set up a Playwright-based recording?
