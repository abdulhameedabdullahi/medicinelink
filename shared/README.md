# shared

Files used by every MedicineLink site. Edit them here, then copy them to the sites:

```
npm run build:brand        # scripts/copy-brand.mjs → each site's brand/ folder
```

| Path | What it is |
|---|---|
| `brand/tokens.css`, `care.css`, `agent.css`, `components.css`, `glass.css` | Design tokens and the two modes from the brand kit: CARE for patients, AGENT for the trace and how-it-works |
| `brand/register-wording.js` | The only allowed NAFDAC wording ("On the NAFDAC register (snapshot …)", "Not found on the register", "Sample register") |
| `brand/quiet-chat.js` | Turns runtime plumbing errors into a plain "busy" message |
| `brand/fonts`, `logo`, `images`, `icons.svg` | Self-hosted fonts (OFL) and brand assets |
| `schemas/` | JSON schemas for the stock CSV, the stock reply and the checker reply |
| `runtime.js` | An early adapter stub. It is no longer loaded by any page; the real runtime is in each site's `runtime/` folder |
