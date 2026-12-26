# MedicineLink

MedicineLink helps people in Kano, Nigeria find which nearby pharmacy has a medicine in stock. A patient asks once. The patient's browser then contacts three independent pharmacy websites, each running its own agent, and a NAFDAC checker site. Results show stock, price and a registration status from a snapshot of the NAFDAC register. The browser asks for consent before each call, and every call is visible in a trace panel.

A registration status says only whether a NAFDAC number appears in the register snapshot. It does not show where a particular pack came from.

## Sites and ports

| Site | Folder | Port |
|---|---|---|
| Patient app (coordinator) | `patient-app` | 8000 |
| Pharmacy 1 | `pharmacy-kit/sites/pharmacy-1/dist` | 8001 |
| Pharmacy 2 | `pharmacy-kit/sites/pharmacy-2/dist` | 8002 |
| Pharmacy 3 | `pharmacy-kit/sites/pharmacy-3/dist` | 8003 |
| NAFDAC checker | `checker` | 8004 |
| AgentLens | `agentlens/web` | 8005 |

## Run everything locally

```
npm run dev:all
```

This starts all six sites with `dev-server.mjs`. Open http://localhost:8000.

## Build the pharmacy sites

```
npm run build:pharmacies
```

The build reads each pharmacy's `stock.csv` and `profile.json` and writes its `dist/` folder. Each pharmacy page shows an "Updated ..." time taken from the build. **Rebuild right before recording the demo**, so "Updated ..." is recent.

The agent runtime in `patient-app/runtime/` must not be edited. Check that every copy of it matches with:

```
node scripts/runtime-copy.mjs
```

The command exits with code 1 if any copy differs.

## AgentLens

AgentLens scans an agentic site's files and reports problems.

```
node agentlens/src/cli.js --fixtures <dir>
node agentlens/src/cli.js --fixtures agentlens/fixtures/clean
node agentlens/src/cli.js --fixtures patient-app
```

`npm run agentlens:ci` runs it in CI mode on all five agent sites: `patient-app`, `checker` and the three pharmacy `dist/` folders. The web report is served on port 8005 by `npm run dev:all`.

## Tests

```
npm test
npm run conformance
```

`npm test` runs the Node tests in `tests/`. `npm run conformance` runs the challenge's Stage 1 check (`check_site.mjs` from the agentic-web repo, expected at `../agentic-web`) against the local sites; `npm run conformance:live` runs it against the deployed ones. Reports go to `audit/conformance/`.

`npm run test:browser` (`tests/browser/cards.mjs`) is out of date since the result-card redesign and is not run in CI.

## Sample data

All data in this repository is sample data, not real stock or a real register copy:

- Each pharmacy's `stock.csv` and `profile.json` in `pharmacy-kit/sites/pharmacy-N/`.
- `checker/data/register.json`, which is marked `"sample": true`.

## Call limits

The runtime in `patient-app/runtime/` sets the real limits, and they are stricter than the PRD:

| Limit | Runtime | PRD |
|---|---|---|
| Remote calls per search | 4 | 8 |
| Calls per peer | 1 | not set |
| Time per search | 90 seconds | 30 seconds |

Three pharmacies plus the checker use all 4 remote calls. A retry, or a fourth pharmacy, leaves no budget for the checker. The runtime then skips the checker and the cards show "Not checked". Each pharmacy can be called only once per search, so the coordinator asks each one for stock and store details in a single request.

## Deployment status

Not deployed yet. The code already uses the production addresses; the router and the Netlify sites still have to be created under them. The steps are in [docs/deploy-checklist.md](docs/deploy-checklist.md). Until then, search works only locally, and only once the router is reachable.

## Demo script (under 2 minutes)

Adapted from the product requirements document, section "Demo video script and submission checklist". Record the live sites, not mock-ups. Show consent happening and do not pre-approve anything. Zoom the browser to 125%.

| Time | On screen | Narration (adapt freely) |
|---|---|---|
| 0:00-0:15 | You on camera, or a street-level shot of a pharmacy | "In Kano, finding a medicine often means going from pharmacy to pharmacy, not knowing who has it, what it costs, or if it's registered." |
| 0:15-0:25 | MedicineLink home; type the search | "MedicineLink lets you ask once. Each pharmacy runs its own agent on its own website." |
| 0:25-0:50 | Consent cards for each origin; rows filling in live | "My agent asks permission, then contacts three independent pharmacy sites and a NAFDAC checker, all from the browser." |
| 0:50-1:10 | Results: stock, price, distance, "Registration found" pill, Prescription needed label | "In seconds I can see who has it, the price, and that it's registered, with an honest note on what that does and doesn't prove." |
| 1:10-1:30 | Trace panel open; then a pharmacy's `agent-manifest.json` in a new tab | "Every call is visible: which site, what was asked, what came back. Each pharmacy publishes its own open agent files." |
| 1:30-1:42 | Terminal: run the command-line pharmacy-kit build on a stock sheet (`npm run build:pharmacies`), then open the generated site. There is no upload page. | "A pharmacist's stock sheet becomes a working agent site with one build command." |
| 1:42-1:50 | AgentLens report; end card with repo link | "And AgentLens, our open-source trust checker, scans any agentic site before you connect. All open source." |

## Wording rule

Result cards and checker pages must not describe a product as genuine, safe, verified or authentic. Registration status uses only these labels: Registration found, Registration expired, Needs review, Not found in register, Not checked.

## License

Apache License 2.0. See [LICENSE](LICENSE).
