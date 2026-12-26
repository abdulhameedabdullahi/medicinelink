# Deployment checklist

Last checked: 26 Dec 2026. This file holds no key or secret.

The production origins are fixed, and every manifest, bridge, CSP and the router allow-list already uses them. What remains is creating the hosts under those exact names.

## Still to do

| # | Item | Where / how | Who | Status |
|---|---|---|---|---|
| 1 | Router KV namespace | `wrangler kv:namespace create RL_KV` in `router/`, then put the printed ID in `router/wrangler.toml`, `[[kv_namespaces]]` field `id` (now `"REPLACE_WITH_KV_NAMESPACE_ID"`) | You (Cloudflare) | TODO |
| 2 | OpenRouter key | `wrangler secret put OPENROUTER_API_KEY` in `router/`. Never in a file, log or commit. | You (OpenRouter) | TODO |
| 3 | Deploy the router | `wrangler deploy` in `router/`. It must answer at `https://ml-router.medicinelink.workers.dev`, which needs your Cloudflare workers subdomain to be `medicinelink`. If it is not, change `llm_router.base_url` in all 5 `agent-manifest.json` files (pharmacies via `pharmacy-kit/template/` + rebuild), the `connect-src` of `patient-app/netlify.toml`, `checker/netlify.toml`, `pharmacy-kit/template/netlify.toml`, and the `--own-origin` list in `package.json`. | You | TODO |
| 4 | Create the Netlify sites | One site per row below, with exactly this name and folder. No `netlify.toml` sets `publish`, so deploy each folder directly, for example `netlify deploy --prod --dir <folder>`. | You (Netlify) | TODO |
| 5 | Check live | `npm run conformance:live`, with `CONFORMANCE_OPENROUTER_API_KEY` set so the real model request is tried. Every site must PASS. | You | TODO |

| Netlify site name | Folder to publish |
|---|---|
| `medicinelink` | `patient-app` |
| `ml-pharmacy-1` | `pharmacy-kit/sites/pharmacy-1/dist` |
| `ml-pharmacy-2` | `pharmacy-kit/sites/pharmacy-2/dist` |
| `ml-pharmacy-3` | `pharmacy-kit/sites/pharmacy-3/dist` |
| `ml-checker` | `checker` |
| `ml-agentlens` | `agentlens/web` |
| `ml-pharmacy-kit` | `pharmacy-kit` (landing page; the "For pharmacies" links in `patient-app/index.html` and `about.html` point here) |

Rebuild the pharmacies (`npm run build:pharmacies`) right before deploying, so their "Updated ..." time is recent.

## Optional review before production

- Localhost entries are still present for local development in `router/src/index.js` (`ALLOWED_ORIGINS`), the `callerOrigins` of the bridges and `checker/site-actions.js`, the `frame-ancestors` of each `/bridge/*` CSP, and the CSPs of `patient-app/netlify.toml` and `agentlens/web/netlify.toml`. They are harmless on a live https site, but can be removed.

## Already done

| Item | Where |
|---|---|
| Router allowed origins list all 6 production sites | `router/src/index.js`, `ALLOWED_ORIGINS` |
| Partner links use production URLs | `patient-app/links.json` (dev-server rewrites them to localhost locally) |
| Patient-app `allowed_peers` names the 3 pharmacies and the checker | `patient-app/agent-manifest.json` |
| Pharmacy and checker bridges accept the production patient app | `callerOrigins` in `pharmacy-kit/template/bridge/bridge-actions.js` (and each `dist/`), `checker/bridge/bridge-actions.js`, `checker/site-actions.js` |
| Bridge frames may be embedded by the production patient app | `frame-ancestors` in each `/bridge/*` CSP |
| Patient-app CSP allows the bridge frames and the router | `patient-app/netlify.toml`, `frame-src` and `connect-src` |
| Pharmacy and checker CSPs allow the router | `connect-src` in `pharmacy-kit/template/netlify.toml` (and each `dist/`) and `checker/netlify.toml` |
| `llm_router.base_url` set in every manifest | `https://ml-router.medicinelink.workers.dev/api/v1` |
