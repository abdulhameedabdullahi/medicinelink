# Forum post draft (Devpost)

**Title:** Free for any team: a NAFDAC register check your agent can call

Hi everyone. We built MedicineLink, which helps someone in Nigeria find a medicine at a
nearby pharmacy and ask for it to be held. One part of it may be useful to your site too:
a **NAFDAC register checker** that any agentic-web site can call.

It checks whether a medicine or product is on Nigeria's NAFDAC public register (a
snapshot of 16 July 2026, 10,831 products). It returns the registration number, product
name and holder. It only reads: it stores nothing, and it gives no medical advice. It
runs on your visitor's model, after your visitor agrees on the consent card.

- Manifest: https://ml-checker.netlify.app/agent-manifest.json
- Network URL for your `tools`: `https://ml-checker.netlify.app/nafdac_checker`
- Add `https://ml-checker.netlify.app` to your `allowed_peers`

Two sample queries:

- `Is NAFDAC number A11-0554 registered?`
- `Is Amlodipine 5 mg tablet on the NAFDAC register? Give the registration number and holder.`

The copy-paste setup, the consent text we suggest, and the limits are here:
https://github.com/abdulhameedabdullahi/medicinelink/blob/main/docs/CALL-US.md

The register is a snapshot, so anything NAFDAC changed after 16 July 2026 isn't in it. If
you try it, I'd love to hear how it went.
