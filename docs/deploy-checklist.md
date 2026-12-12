# Deployment checklist

Every item below blocks a production deployment. This file lists what is needed, where it is used, and who provides it. It holds no key, ID or hostname value. Quoted "current value" strings are the placeholders or local-development strings already in the repository. Nothing here has been deployed.

Status is TODO for every row until the owner supplies the value outside this file and applies it in the listed place.

| # | Item | Where it is used (file and field) | Current value | Who provides it | Status |
|---|---|---|---|---|---|
| 1 | Router KV namespace ID | `router/wrangler.toml`, `[[kv_namespaces]]` field `id` (binding `RL_KV`, used for rate limiting in `router/src/index.js`) | `"REPLACE_WITH_KV_NAMESPACE_ID"` | You (Cloudflare account) | TODO |
| 2 | OpenRouter API key | Worker secret `OPENROUTER_API_KEY`, read as `env.OPENROUTER_API_KEY` in `router/src/index.js`. Set only with `wrangler secret put OPENROUTER_API_KEY`. Never in a file, log or commit. | not in repo (correct) | You (OpenRouter account) | TODO |
| 3 | Router allowed CORS origins | `router/src/index.js`, constant `ALLOWED_ORIGINS`. It has one production entry, `https://medicinelink.netlify.app`, plus `localhost` and `127.0.0.1` ports 8000 to 8003 (no 8004, the checker). It must list the real production origin of every site that calls the router: patient-app, 3 pharmacies, checker. Remove the localhost entries for production if not wanted. Related: the `HTTP-Referer` header value in the same file. | `https://medicinelink.netlify.app` (existing string, unconfirmed as a real site) | You: confirm the final site origins | TODO |
| 4 | Production hostname, pharmacy 1 | `patient-app/links.prod.json`, `networks.medicinelink.pharmacy_1` | `"PHARMACY_1_NETLIFY_ORIGIN/pharmacy"` | You (Netlify) | TODO |
| 5 | Production hostname, pharmacy 2 | `patient-app/links.prod.json`, `networks.medicinelink.pharmacy_2` | `"PHARMACY_2_NETLIFY_ORIGIN/pharmacy"` | You (Netlify) | TODO |
| 6 | Production hostname, pharmacy 3 | `patient-app/links.prod.json`, `networks.medicinelink.pharmacy_3` | `"PHARMACY_3_NETLIFY_ORIGIN/pharmacy"` | You (Netlify) | TODO |
| 7 | Production hostname, NAFDAC checker | `patient-app/links.prod.json`, `networks.medicinelink.nafdac_checker` | `"CHECKER_NETLIFY_ORIGIN/nafdac_checker"` | You (Netlify) | TODO |
| 8 | Production `allowed_peers`, pharmacies and checker | `allowed_peers` in `pharmacy-kit/template/agent-manifest.json` (source for `pharmacy-kit/build.js`), `pharmacy-kit/sites/pharmacy-{1,2,3}/dist/agent-manifest.json`, and `checker/agent-manifest.json`. Each must name the production patient-app origin. | `["http://localhost:8000"]` | You: patient-app production origin | TODO |
| 9 | Production `allowed_peers`, patient-app | `allowed_peers` in `patient-app/agent-manifest.json`. Must name the production origins of the 3 pharmacies and the checker. | `["http://localhost:8001", "http://localhost:8002", "http://localhost:8003", "http://localhost:8004"]` | You: the four production origins from rows 4 to 7 | TODO |
| 10 | Production `callerOrigins`, pharmacy bridge | `callerOrigins` in `pharmacy-kit/template/bridge/bridge-actions.js` (line 37) and in `pharmacy-kit/sites/pharmacy-{1,2,3}/dist/bridge/bridge-actions.js` (line 37). Must name the production patient-app origin. | `['http://localhost:8000']` | You: patient-app production origin | TODO |
| 11 | Production `callerOrigins`, checker `check_registrations` | `callerOrigins` in `checker/bridge/bridge-actions.js` (line 22), the bridge version of the `check_registrations` action. Also in `checker/site-actions.js` (line 21), the same action registered on the checker's own page. Both must name the production patient-app origin. | `['http://localhost:8000']` | You: patient-app production origin | TODO |
| 12 | `llm_router.base_url` host | `llm_router.base_url` in `patient-app/agent-manifest.json`, `checker/agent-manifest.json`, `pharmacy-kit/template/agent-manifest.json`, and `pharmacy-kit/sites/pharmacy-{1,2,3}/dist/agent-manifest.json`. It must be the deployed Worker host. | `https://ml-router.medicinelink.workers.dev/api/v1` (does not resolve today) | You: confirm the deployed Worker host | TODO |
| 13 | `netlify.toml`, patient-app | `patient-app/netlify.toml`: publish folder, CORS `[[headers]]` paths, CSP (see rows 19 to 21) | see CSP rows | You, with a review | TODO |
| 14 | `netlify.toml`, pharmacy 1 | `pharmacy-kit/sites/pharmacy-1/dist/netlify.toml` (generated from `pharmacy-kit/template/netlify.toml`): publish folder, CORS paths, CSP | see CSP rows | You, with a review | TODO |
| 15 | `netlify.toml`, pharmacy 2 | `pharmacy-kit/sites/pharmacy-2/dist/netlify.toml`: same fields as row 14 | see CSP rows | You, with a review | TODO |
| 16 | `netlify.toml`, pharmacy 3 | `pharmacy-kit/sites/pharmacy-3/dist/netlify.toml`: same fields as row 14 | see CSP rows | You, with a review | TODO |
| 17 | `netlify.toml`, NAFDAC checker | `checker/netlify.toml`: publish folder, CORS paths, CSP. Its CSP also has `frame-src 'self'`. | see CSP rows | You, with a review | TODO |
| 18 | `netlify.toml`, AgentLens | `agentlens/web/netlify.toml`: publish folder. Its CSP `connect-src` lists `http://localhost:8000` to `8004`, and it uses `frame-ancestors 'none'`. Review the localhost entries for production. | localhost origins in `connect-src` | You, with a review | TODO |
| 19 | Patient-app CSP gap: `frame-src` | `patient-app/netlify.toml`, `Content-Security-Policy`, directive `frame-src`. It is `'self'`, so the browser blocks the pharmacy and checker bridge iframes in production. The production origins of rows 4 to 7 must be added. | `frame-src 'self'` | You: origins from rows 4 to 7 | TODO |
| 20 | Patient-app CSP gap: `connect-src`, router host | `patient-app/netlify.toml`, directive `connect-src`. It lists `'self'`, `https://openrouter.ai`, `https://api.openai.com`, `https://api.otari.ai`, `https://eu.api.otari.ai` and `https://*.netlify.app`. It has no entry for the router host, so calls to the Worker at the row 12 host are blocked. | no router host entry | You: Worker host from row 12 | TODO |
| 21 | Pharmacy and checker CSP: same `frame-src` and `connect-src` shape | `pharmacy-kit/template/netlify.toml` (and the generated `dist/netlify.toml` of each pharmacy) and `checker/netlify.toml` use the same `connect-src` list and `frame-src 'self'`. Check whether each needs the router host and whether it frames any other origin. | same as row 20 | You, with a review | TODO |

## Notes

- Rows 8 to 12 touch committed manifests and bridge files. After the production values are known, rebuild pharmacies with `pharmacy-kit/build.js` and review the diff before deploying.
- Rows 4 to 7 use the placeholder pattern `<NAME>_NETLIFY_ORIGIN/<network>`. Replace the placeholder with the real origin only when it is known.
- Do not store the OpenRouter key (row 2) anywhere in the repository, in logs, or in a commit.
