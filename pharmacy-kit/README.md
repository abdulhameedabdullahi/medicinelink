# pharmacy-kit

Turns a pharmacy's stock list into its own agentic website. Each pharmacy keeps its data on its own site; MedicineLink never holds a copy.

```
npm run build:pharmacies          # builds all three sample pharmacies
node pharmacy-kit/build.js sites/pharmacy-1
```

Input: `sites/<id>/profile.json` and `sites/<id>/stock.csv` (checked by `validate.js`). Output: `sites/<id>/dist/`, a copy of `template/` with a generated `stock.json` and the profile injected into each page.

## The template

| File | What it does |
|---|---|
| `index.html` | The pharmacy's public page: stock and contact |
| `requests.html`, `js/requests.js` | The pharmacist's **Requests** screen: pending holds with **Yes, hold it** / **No** and an optional "held until" time. Protected by a per-pharmacy PIN |
| `upload-stock.html`, `js/upload.js` | "Upload your stock list" |
| `js/hold.js` | The `request_hold` action: runs on the pharmacy's own origin, after the runtime's confirmation, and files the hold with the hold service |
| `pharmacy.hocon` → `pharmacy.network.json` | Three agents: `pharmacy_desk` (front) routes to `stock_desk` (stock lookups) or `hold_desk` (hold requests) |
| `bridge/bridge-actions.js` | Actions callable only from the patient app's origin |
| `onboarding.html`, `update-stock.html` | Kept but hidden in this version |

## The sample pharmacies

`sites/pharmacy-1` Al-Hasan Pharmacy, `sites/pharmacy-2` Fatima's Chemist and `sites/pharmacy-3` Unity Pharmacy. All three, with their stock and prices, are **sample data**. Their demo PINs are in the root README.

`index.html` at this folder's root is the Pharmacy Kit landing page (local port 8006).
