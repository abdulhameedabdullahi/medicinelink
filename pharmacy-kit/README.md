# pharmacy-kit

Turns a pharmacy's stock list into its own agentic website. Each pharmacy's stock lives on its own page. When a pharmacist publishes an upload from the dashboard, the list is also kept by the MedicineLink worker (KV, PIN-protected) so that pharmacy's page reads the latest version. The pharmacy's own file is the fallback.

```
node scripts/generate-demo-pharmacies.mjs   # writes places/** (the 20 sample pharmacies)
npm run build:pharmacies                     # builds hosts/<place>/ for all four places
node pharmacy-kit/build.js kano              # one place
```

Input: `places/places.json` and `places/<place>/<slug>/{profile.json, stock.csv}` (checked by `validate.js`).
Output: `hosts/<place>/`, one Cloudflare Pages site per place (for example `ml-pharmacies-kano.pages.dev`). Each pharmacy sits at its own base path (`/<slug>/`) with its own `agent-manifest.json`, network, stock and profile. The five pharmacies of a place share `runtime/`, `brand/` and `data/`. `redirects/` holds the old `ml-pharmacy-1/2/3` sites (301 to the new Kano addresses). The build also writes `router/src/pharmacies.gen.js` and `patient-app/data/places.json`.

## The template

| File | What it does |
|---|---|
| `index.html`, `js/app.js` | The pharmacy's public page: stock, contact, and its chat assistant |
| `js/chat.js`, `js/chat-core.js` | The chat people see: stock answers as cards built from the tool data, and a reply guard that swaps any reply with JSON or wrong names/numbers for a template ("Reply corrected" in the trace) |
| `dashboard.html`, `js/dashboard.js` | The pharmacist's dashboard, PIN-protected: **Requests** (hold requests, Yes / No), **Update stock** (CSV or Excel template, upload, row-by-row check, preview, Publish, privacy choices) and **My listing** |
| `requests.html`, `upload-stock.html` | Older single screens, kept as direct links; the dashboard covers both |
| `js/persona.js` | The "View as: Patient / Pharmacist" switch |
| `js/hold.js`, `js/hold-status.js` | The `request_hold` action (runs on the pharmacy's own origin after the runtime's confirmation) and the hold progress shown to the patient |
| `js/stock-actions.js`, `site-actions.js` | Site actions `get_stock`, `stock_summary` and `get_store_info` (the runtime names them `website_get_stock`, …; `stock_summary` gives counts by availability, respecting the privacy settings) |
| `pharmacy.hocon` → `pharmacy.network.json` | `pharmacy_desk` (front) routes to `stock_desk` (stock) or `hold_desk` (holds) |
| `bridge/bridge-actions.js` | Actions callable only from the patient app's origin |

## The sample pharmacies

Twenty, five in each of Abuja (FCT), Kano, Kaduna and Lagos. Fatima's Chemist, Al-Hasan Pharmacy and Unity Pharmacy are in Kano. All names, addresses, phone numbers, stock and prices are **sample data**. Stock uses real NAFDAC registration numbers from the register snapshot. The demo PINs are listed in `docs/DEPLOY.md`.

`index.html` at this folder's root is the Pharmacy Kit landing page (local port 8006). Its links name the live sites; `js/local-links.js` points them at the local ports when run locally.
