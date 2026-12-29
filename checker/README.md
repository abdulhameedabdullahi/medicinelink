# checker

The NAFDAC register checker (https://ml-checker.netlify.app, local port 8004). An agentic site with one agent, `checker_desk`, and one action, `check_registrations`, which looks NAFDAC numbers up in a register snapshot.

| File | What it does |
|---|---|
| `data/register.json` | The register snapshot. The NAFDAC public register, collected via Drug Check, snapshot 16 July 2026 (10,831 products, `"sample": false`) |
| `js/lookup.js` | Pure lookup used by the page and the agent action |
| `nafdac_checker.hocon` → `nafdac_checker.network.json` | The checker network |
| `bridge/bridge-actions.js` | Accepts calls only from the patient app |

Wording (from `shared/brand/register-wording.js`): "On the NAFDAC register (snapshot [date])" or "Not found on the register". While the register is sample data, "Sample register". Never "verified" or "genuine": registration says nothing about a particular pack.

To import the real NAFDAC Drug Check export:

```
node scripts/import-register.mjs <export.csv|export.json> --snapshot-date YYYY-MM-DD [--dry-run]
```

(Tested in `tests/import-register.test.mjs`.)
