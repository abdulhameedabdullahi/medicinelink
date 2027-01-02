# Hackathon rules check, 2 January 2027

**Sources.** The Devpost rules page (cognizant-agenticweb.devpost.com/rules) refuses automated requests (HTTP 403), so it could not be re-read today. This check uses: the official-rules table copied into the MedicineLink PRD (submission requirements, judging criteria, rules to respect), the agentic-web README FAQ and `conformance/judging.md` (agentic-web `e6dff3d`, 31 Dec 2026), and the brief's list. **Please re-read the Devpost rules page yourself once** and tell me about anything not in this table.

PASS = met, with evidence. FIX = was wrong, fixed on `jan02-cleanup`. ME = only you can do it.

| # | Rule | Result | Evidence |
|---|---|---|---|
| 1 | A public, conforming `agent-manifest.json` and network file at the submitted URL | PASS | https://medicinelink.pages.dev/agent-manifest.json and `/medicinelink.network.json` answer 200 with JSON and CORS `*`; the same for the checker and all 20 pharmacies. `audit/live-check-final.txt`. |
| 2 | A runtime that runs the network in the browser | PASS | The agentic-web browser runtime in each site's `runtime/` (Apache-2.0, patches marked `MedicineLink patch`). |
| 3 | An interface for people or agents | PASS | Patient search and results; each pharmacy's page, chat and dashboard; the checker page; shared reads in `bridge/bridge-actions.js` for other sites' agents. |
| 4 | Optional LLM and key settings | PASS | Only on `/judges.html`, linked from no page (only code comments mention it), sent with `noindex, nofollow` and `no-store`. Without a key the sites pay for the model. |
| 5 | The network interacts with the website and with other agentic sites | PASS | `show_results` site action fills the page; the coordinator calls five pharmacy networks and the checker on other origins; the hold opens the pharmacy's own window; Agent Customs (another team) is called. |
| 6 | Calls to other sites only with consent | PASS | A consent card per site, naming it and what is sent (`consent.js`); the Agent Customs card says only the web address is sent. Tests: `trust-check.test.mjs`, `tests/browser/trust-e2e.mjs`, `hold-e2e.mjs`. |
| 7 | Conforms to the spec as of the start of the submission period | PASS | MVP Profile 0.2; the official FAQ: "MVP Profile 0.2 or 0.3. They are the same apart from fixed links and typos." |
| 8 | The official Stage 1 check passes on the live site | PASS | `npm run check:live`: all six checked sites PASS, 0 fail, 0 warn (`audit/live-check-final.txt`). Locally 49/49 (`npm run conformance`). |
| 9 | The judges' batch will check our URL | PASS / ME | The batch skips only the bare host `pages.dev`, not its subdomains (`PLATFORM_HOSTS` in `batch_run.mjs`). It checks the **first** http(s) URL in the Site URL field. **ME:** put `https://medicinelink.pages.dev/` first in Devpost's site URL field. |
| 10 | Free and unrestricted testing until 18 Jan 2027, 5:00 pm PT | PASS | No sign-up or account anywhere; publisher-funded model route (no key needed); demo PINs in the README, in `docs/DEPLOY.md` and pre-filled on each dashboard. |
| 11 | Daily limits keep a reserve for new visitors and the checker | PASS | `router/src/limits.js`: 120 requests per visitor per day; the last 15% of the day's allowance only for visitors new that day, 20 requests each (one search, or the checker's one request). |
| 12 | Sites live until at least 25 Jan 2027 | ME | All 7 Pages sites and the worker are live on free plans with no expiry. **ME:** don't delete the projects; don't rotate the provider keys, PINs or `IP_HASH_SALT` during judging; keep an eye on the OpenRouter/Groq allowance. |
| 13 | Visitor keys never touch our servers | PASS | The worker refuses `Authorization`, `x-api-key` and `api-key` unread (`router/src/index.js`, `router.test.mjs`); `phase0-key-leak.mjs` and `audit/judges/` (6 providers): the key appears only in requests to the provider. |
| 14 | English everywhere | PASS | Every page is `lang="en"`; no other language in the UI. (Area names such as Sabon Gari are place names.) |
| 15 | New or significantly updated during the submission period | PASS / ME | First commit 9 Dec 2026; the README's "What's new during the challenge" dates match the git history (checked commit by commit; the 2 Jan line is now in date order). Drug Check (before 11 Nov 2026) is credited as the source of the register data only. **ME:** say the same in the Devpost write-up. |
| 16 | Third-party code, data and assets used per their licences, and credited | PASS | README "Credits and licences": agentic-web runtime (Apache-2.0, `runtime/LICENSE.txt`), five fonts (OFL-1.1, a licence file each in `brand/fonts/`), Leaflet noted as no longer shipped (removed from dependencies too), the NAFDAC register source, Agent Customs (added today). `audit/code-audit-2027-01-02.md` lists every dependency's licence. |
| 17 | NAFDAC register data used as its terms allow | ME | The README says "used for information only; check the terms at the source". **ME:** confirm the NAFDAC Greenbook terms allow showing registration numbers and holders, or say in Devpost that it is a public register used for information. |
| 18 | No third-party trademarks or logos without permission | PASS | Only MedicineLink's own marks ship (`shared/brand/logo/`). NAFDAC, Agent Customs and the AI providers are named in text only, no logos. Agent Customs is always called "another team's site". |
| 19 | No real pharmacy presented as real; demo data labelled | PASS | All 20 pharmacies are generated (`scripts/generate-demo-pharmacies.mjs`) and shown as "Name (demo)" everywhere (`demo-label.test.mjs`; e2e "every pharmacy name shows (demo)"); rows say "Sample data"; phone numbers say "Sample numbers: they do not ring anyone". Note: generic names such as "Unity Pharmacy" may match a real business somewhere; the "(demo)" label is on every mention. |
| 20 | No medical advice, doses or substitutes | PASS | The coordinator refuses "What can I take instead?" with "Ask a pharmacist or doctor" (e2e, `audit/devpost/08-no-substitutes.png`); another strength is "Not listed", cannot be held, and says to ask a pharmacist; the pharmacy chat has a reply guard (`chat.test.mjs`); partners are bound by the same rule. No dose wording in the UI. |
| 21 | No invented users, quotes, statistics or test results | PASS / FIX | The README's opening blockquote is the user story (a scenario), not a quote from a real person. "No real pharmacy has joined yet" is stated. **FIX:** the README's conformance line still said "live run pending deployment" with 29 Dec numbers; it now gives today's real results. |
| 22 | Open source and public | PASS | github.com/abdulhameedabdullahi/medicinelink is public (GitHub API: `private: false`), Apache-2.0. |
| 23 | Submission: text description, video under 2 minutes narrated by you (YouTube, no copyrighted music), screenshots | ME | Screenshots are ready in `audit/devpost/` (11 images; they show the current UI, but check the address bar shows pages.dev where an address is visible). |
| 24 | Otari email and feedback, if Otari is used | N/A | Otari is offered on the judges' page only; the sites do not use it. |
| 25 | The project works as described in the Devpost story | ME | The story is not in the repository, so it could not be checked sentence by sentence. See "Facts to check your story against" below. |
| 26 | (Optional) Listed on the official Agentic Websites list | ME | MedicineLink is not in `docs/agentic_websites.md` of agentic-web. To be listed, open a pull request adding a row (FAQ "How do I find other sites, and get mine listed?"). |

## Facts to check your Devpost story against

Change any sentence in the story that says otherwise:

1. **Addresses:** every link is `*.pages.dev` (not `netlify.app`). The sites are on Cloudflare Pages, the worker at `ml-router.medicinelink.workers.dev`.
2. **Scale:** 20 demo pharmacies in 4 places (Abuja FCT, Kano, Kaduna, Lagos), five per place; a search asks the five pharmacies of the chosen place plus the checker. Not "three pharmacies".
3. **All pharmacy data is sample data**, labelled "(demo)"; no real pharmacy has joined. Medicine names and NAFDAC numbers are real (snapshot of 16 July 2026, 10,831 products).
4. **No key needed:** the sites pay for the model (free providers first: Groq, Cloudflare Workers AI, OpenRouter free). A judge may use their own key on the hidden `/judges.html`; it goes straight to the provider.
5. **Partner:** Agent Customs (another team) is the site safety check; only the pharmacy's web address is sent, after the visitor agrees. We do not claim it proves a site is safe: results read "No problems found" / "Problems found: …".
6. **Hold flow:** the patient asks; the pharmacy's own site opens to confirm; the pharmacist taps "Yes, hold it" with the demo PIN; the patient sees "Held for you until …". Holds are deleted after 24 hours.
7. **Never:** diagnosis, doses or substitutes; never "verified" or "genuine" about a pack.
8. **Keep-live:** until at least 25 January 2027.
9. **Test results**, if quoted: use only the numbers in this branch's final report (unit, AgentLens, conformance, e2e, live check).
