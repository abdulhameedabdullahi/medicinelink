# Model input per search — before and after (30 Dec 2026)

Measured with `node tests/browser/token-budget.mjs --out audit/tokens/<name>.json`: the
"Amlodipine 5 mg" search in the real patient app against the scripted test model, which
logs every model request. Prompt tokens are estimated as characters / 4 (messages plus
tool definitions), so compare the two runs with each other, not with a provider's bill.
Both runs end with the same rows: Fatima's Chemist Has it · Unity Pharmacy Few left ·
Al-Hasan Pharmacy Not today.

| | Model calls | Prompt tokens (est.) |
|---|---|---|
| **Before** (`before.json`) | 18 | 26,275 |
| **After** (`after.json`) | 12 | 12,364 |
| Change | −33% | −53% |

| Agent | Before: calls / tokens | After: calls / tokens |
|---|---|---|
| coordinator (patient app) | 4 / 13,533 | 4 / 7,100 |
| pharmacy front desk ×3 | 6 / 5,524 | 6 / 4,522 |
| pharmacy stock desk ×3 | 6 / 4,828 | — (removed) |
| NAFDAC checker | 2 / 2,390 | 2 / 742 |

What changed:

- **Pharmacy: one agent instead of three.** `pharmacy_desk` calls the site's
  `get_stock` action itself; `get_stock` returns only the fields a search shows plus the
  pharmacy's exact name and contact details, so one action call answers a search
  (`pharmacy-kit/template/js/stock-actions.js`). Hold requests call `request_hold`
  directly. Fields such as `pack_size` and `expiry_date` no longer reach any model.
- **Shorter instructions** for the coordinator, pharmacy and checker, and a shorter hold
  action description.
- **No CRUSE block** on the coordinator and checker: the runtime's widget instructions
  and `render_cruse` tool (~600 tokens a call) were never used; results show through
  `website_show_results`.
- **Smaller results call.** Rows carry only pharmacy id, medicine, strength, form,
  availability and NAFDAC number/status; price, contacts and update time come from each
  pharmacy's own files, so the model no longer writes them out.
- **max_tokens capped at 1,024** by the router (the runtime sends none).
- **Paced calls.** The page spaces model calls 1.5 s apart and keeps them under 14,000
  estimated tokens a minute, never waiting more than 8 s for one call
  (`patient-app/js/pace.js`), so a search stays inside the runtime's 90 seconds.

Not reducible without changing the runtime: the coordinator's final one-sentence reply
after the results are shown (~2,200 tokens, it re-reads the whole turn) and the runtime's
own tool descriptions for partner networks.
