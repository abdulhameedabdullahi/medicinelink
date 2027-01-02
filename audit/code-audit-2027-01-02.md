# Code audit, 2 January 2027

Scope: the hand-written code of all seven sites and the worker (64 files: `patient-app/`, `checker/`, `agentlens/`, `pharmacy-kit/` template and build, `router/src/`, `scripts/`, `shared/brand/`, `dev-server.mjs`), the live headers, the dependencies and the full git history. Not audited line by line: the agentic-web runtime copies in each `runtime/` folder (third-party, Apache-2.0, with our marked patches) and generated output (`pharmacy-kit/hosts/`, `*/brand/` copies).

Branch `jan02-cleanup`. "Fixed" items are committed there with a test where one fits.

## Findings

| # | Rank | Area | Finding | What was done |
|---|---|---|---|---|
| 1 | Medium | Security (XSS) | The `esc()` helpers in `patient-app/js/trace.js`, `checker/js/app.js` and `agentlens/web/js/app.js` returned `String(value)` **unescaped** when the value was not a string. An Error or array carrying HTML (such as a remote network's error text reaching the trace) would have been written into `innerHTML` raw. The trace also wrote `duration`, `scope` and `agentCount` without escaping. | **Fixed.** `esc()` now always escapes `& < > " '`; the trace escapes every field. Test: `tests/escape.test.mjs`. |
| 2 | Medium | Correctness | The `show_results` schema told the model that the `pharmacy` field is "exactly: pharmacy_1, pharmacy_2 or pharmacy_3". Every place has five pharmacies (`pharmacy_1`–`pharmacy_5`) since 1 January, so the model was told rows from pharmacies 4 and 5 were invalid. | **Fixed.** The description names all five. |
| 3 | Medium | Accessibility | Muted text (`--ink-3`, #7C8781) had a contrast of 3.3:1 on the page background and 3.7:1 on white, below WCAG AA (4.5:1). Lighthouse flagged it on every page. | **Fixed.** `--ink-3` is #5F6A64 (5.0:1 and 5.6:1), copied to every site's brand folder. |
| 4 | Medium | Accessibility | The hold button's accessible name ("Ask Fatima's Chemist to hold …") did not contain its visible text "Ask to hold" (WCAG 2.5.3 Label in Name), so voice-control users could not say what they see. | **Fixed.** The name is "Ask to hold: <medicine> at <pharmacy>" (or "Not available today: …"). |
| 5 | Medium | Dependencies | `npm audit` in `router/` reports 8 advisories (7 high, 1 moderate): `@fastify/busboy`, `esbuild`, `miniflare`, `sharp`, `undici`, `ws`, `zod`, all inside **wrangler 3**. | **Known limit.** They are build and deploy tools on this computer. The deployed worker has no npm dependencies at all. The fix is wrangler 4, which you asked not to upgrade to before judging. The root `npm audit` is clean (0). |
| 6 | Low | Security | A result card's Details link and site safety row used `pharmacy_base` without checking its scheme. It comes from our own peer list, and the `show_results` schema (`additionalProperties: false`) already refuses a model-supplied value, so no path was found to exploit it. | **Fixed** as defence in depth: only an http(s) address becomes a link. |
| 7 | Low | Accessibility | The About page's place link had no accessible name when its text is hidden on small screens (Lighthouse `link-name`). | **Fixed** with an `aria-label`. |
| 8 | Low | Quality | Five functions were never called: `clearConsent`, `kanoHour`, `peerByLabel`, `peerBySlot`, `rowsToCsv`. One stale comment (three pharmacies in `pace.js`). | **Fixed** (removed; comment corrected). |
| 9 | Low | Hygiene | `.gitignore` did not cover `.env.*`, log files or `desktop.ini`. | **Fixed.** |
| 10 | Low | Dependencies | `leaflet` was still a dev dependency after the map page was removed. | **Fixed** (removed). |
| 11 | Low | Security | A pharmacy PIN is 6 digits, with a lockout after 10 wrong tries per visitor (hashed IP) per hour. Someone with many IP addresses could keep guessing. | **Known limit.** The demo PINs are public by design; the README says a real rollout needs proper pharmacist accounts. |
| 12 | Low | Security | If the `IP_HASH_SALT` secret were missing, IP hashes would be unsalted (still one-way, still changing daily). | **Known limit.** The secret is set on the live worker. |
| 13 | Low | Limits | The model route reads the whole body before checking `MAX_BODY_BYTES` (256 KB), and it does not remove an `n` (several answers) field. Only our seven origins may call it, under per-IP hourly and daily limits. | **Known limit.** Cloudflare caps request bodies; the origin allow-list and limits bound the cost. |
| 14 | Low | Correctness | The pharmacy's hold list in KV (`idx:<pharmacy>`) is updated read-modify-write. Two requests for the same pharmacy in the same instant could drop one from the Requests screen. The hold itself is stored and its status page works. | **Known limit** (KV has no transactions; demo traffic is light). |
| 15 | Low | Accessibility | Lighthouse also flags some pills (`pill--ok`, `pill--neutral`) on the see-through glass layers. On their own backgrounds they pass (4.8:1 and 5.7:1). | **Known limit.** |
| 16 | Low | Quality | Each site has its own small escape helper (5 copies), because every site must deploy on its own. After fix 1 they all follow the same rule. `patient-app/js/app.js` is long (568 lines), and so is the worker's `fetch` handler. | **Known limit.** Splitting them now would be a rewrite during the freeze. |
| 17 | Low | Testing | The end-to-end run uses a 1440 px window; the 390 px layout is covered by screenshots (`audit/screens/*-390.png`, `--shots`) and Lighthouse mobile runs (96), not by a default e2e run. | **Known limit.** |

No High findings.

## What was checked and found sound

**XSS.** Every HTML sink in the hand-written code was listed (`innerHTML`, `insertAdjacentHTML`; no `document.write`, `eval` or `new Function`). Every value from a model, a pharmacy, a partner or the visitor goes through an escape helper; the remaining interpolations are constants, counts, or the output of other escaping builders. The other UI files (`consent.js`, `chips.js`, the pharmacy dashboard, requests, chat and upload scripts) build elements with `textContent`. Phone and WhatsApp links are reduced to digits.

**Injection.** Replies from pharmacies, the checker and Agent Customs are schema-checked and scanned (`findInjection`); flagged text is shown in the trace as data and never followed. The malicious fixture pharmacy proves it in unit tests and the `--evil` browser run.

**Headers on all 7 live sites.** Checked with `curl -I` after the move to Pages: one CSP per page, `nosniff`, `Referrer-Policy`, CORS only on public files and bridges, bridge pages with their own narrow CSP, AgentLens `DENY`, the judges' page `noindex`. `tests/headers-file.test.mjs` follows Pages' rule order.

**Worker.** CORS and the model route answer only our seven origins (and localhost); the old Netlify origin gets 403. Requests carrying `Authorization`, `x-api-key` or `api-key` are refused unread. The worker picks the model and provider, and caps `max_tokens` and the body size. Holds: each pharmacy origin may act only for its own pharmacy, the patient app may only read a status, input is validated (HTML, lengths, times), holds delete themselves after 24 hours, and an expired hold is never returned. PINs are compared in constant time (both sides hashed first), with a per-IP hourly lockout. IPs are hashed with the salt and the day and never stored.

**Secrets.** The working tree and the full git history (every commit on every branch) were scanned for Groq, OpenRouter, OpenAI, Anthropic, GitHub, AWS, Google and Slack key shapes, private keys, OAuth tokens and bearer tokens: **none found**. The only key-like strings are the test sentinel `sk-test-DISQ-CHECK` and the deliberately fake `sk-or-v1-xxxx…` in the AgentLens fixture. `router/.dev.vars` (local test keys) is git-ignored and was never committed.

**Visitor keys.** A judge's key is kept in their browser and sent only to their provider (`judge-key.js`); the worker refuses key headers; `tests/browser/phase0-key-leak.mjs` and the six `audit/judges/` runs found the key in no request but the provider's.

**Agent Customs and read replies.** Only the pharmacy's public network URL is sent (`trust-check.test.mjs`: "no PII"); the `site_safety` agent passes no private data (`to_downstream.sly_data: []`); cross-site `sly_data` is deny-by-default. The pharmacies' and the checker's shared reads return public data only (`inbound.test.mjs`); `request_hold` accepts only the patient app.

**Error handling.** Tested: every provider down or slow (busy message, never an error page), a 429 that resets soon, the per-IP and daily limits, a pharmacy that does not answer (partial results), Agent Customs down, slow or returning a bad shape ("Check unavailable right now"), an unknown medicine, an expired or unknown hold (404, shown as "Expired"), D1 counters expiring. An empty search does nothing; "no stock anywhere" shows "None of the 5 pharmacies near you has it today. Try another area." with a button to change area.

**No emoji in the UI.** Scanned all pages and scripts; the only matches are CLI check marks and the code that strips the runtime's warning emoji.

## Dependencies and licences

| Package | Where | Licence | Shipped to visitors? |
|---|---|---|---|
| `@fontsource/plus-jakarta-sans`, `public-sans`, `ibm-plex-mono`, `jetbrains-mono`, `space-grotesk` | fonts | OFL-1.1 | The font files, with each `OFL-<font>.txt` in `brand/fonts/` |
| agentic-web runtime (copied, not an npm package) | each site's `runtime/` | Apache-2.0 (`runtime/LICENSE.txt`) | Yes, with our patches marked |
| `playwright-core` | browser tests | Apache-2.0 | No |
| `@resvg/resvg-js` | favicon script | MPL-2.0 | No |
| `wrangler` 3 | router deploy | MIT OR Apache-2.0 | No |
| NAFDAC register snapshot | `checker/data/register.json` | Public register; credited in the README | Yes (data) |

`npm audit`: root 0; `router/` 8 (see finding 5). No unused packages remain.
