# patient-app

The MedicineLink patient app (https://medicinelink.netlify.app, local port 8000). It is the coordinator: the patient searches once, and the agent in their browser asks each pharmacy site and the NAFDAC checker, after asking for consent.

| File | What it does |
|---|---|
| `index.html` | Home and results: one search box, results with availability first, Ask to hold, hold status, the "View as: Patient \| Pharmacist" switch |
| `js/app.js` | Search flow and page state |
| `js/results.js` | Result rows: Has it / Few left / Not today, then distance, then price; "Stock updated … by the pharmacy"; "Sample data" |
| `js/verify.js` | Checks every row against the pharmacy's own `stock.json` and `profile.json` (the file wins over the model) and flags injected instructions |
| `js/hold.js` | The hold form, the confirm step, polling for "Held for you until …" / "Not available — try …" |
| `js/consent.js` | The per-site consent card |
| `js/trace.js` | The agent trace drawer (AGENT mode) |
| `js/peers.js` | Partner site addresses (from `links.json`) |
| `judges.html`, `js/judge-key.js` | Hidden page where a judge can use their own provider key (straight to the provider) |
| `medicinelink.hocon` → `medicinelink.network.json` | The coordinator network (built with agentic-web `build_network.mjs`) |
| `agent-manifest.json`, `links.json`, `site-actions.js`, `site.js` | Profile 0.2 published files and runtime wiring |
| `config.json` | Address of the hold service (status reads only) |
| `runtime/` | The agentic-web runtime, copied unchanged. Do not edit |
| `map.html`, `detail.html`, `about.html` | Kept but hidden from navigation in this version |

Rules: CARE mode for everything the patient sees; AGENT mode only in the trace. No key UI except `judges.html`. No diagnosis, doses or substitutes.
