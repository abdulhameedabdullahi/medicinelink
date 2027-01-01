# Outreach drafts (to send yourself)

Drafts only. Nothing here has been sent. Before sending, check that the sites are
deployed: the links point at the live addresses.

Link used in every message:
https://github.com/abdulhameedabdullahi/medicinelink/blob/main/docs/CALL-US.md

## Teams we now call

### Agent Customs (https://montbaga.github.io/agent-customs/)

Where: their Devpost entry page, or the challenge forum.

> Hi from MedicineLink (find who has a medicine in stock in Nigeria, then ask the pharmacy to hold it). Thank you for Agent Customs, and for sharing `inspect_agent_network` with every site. We now call you as a site safety check on pharmacy sites. Each result card has a "Check this pharmacy's site" button. It also runs on its own before we ask a pharmacy site we don't already know. We send only that site's public network address, after the visitor agrees, and nothing about the visitor. We also list your network in our `site_safety` agent, so your own assistant can answer in AGENT mode. Your verdict is an extra signal: a flagged site gets a warning, and our own checks always run.
>
> If it's ever useful, our NAFDAC register checker is open to every site: `https://ml-checker.netlify.app/nafdac_checker`. It says whether a medicine is on Nigeria's NAFDAC public register (snapshot 16 July 2026) and gives no medical advice. Details: https://github.com/abdulhameedabdullahi/medicinelink/blob/main/docs/CALL-US.md

## Teams that also call Agent Customs

### AllergyLens Desk (https://ashurahen123.github.io/allergylens-desk/)

> Hi from MedicineLink. We liked how AllergyLens Desk calls Agent Customs; we now do the same for pharmacy sites. If you ever add medicines or Nigerian products, our NAFDAC register checker is open to every site, read-only: `https://ml-checker.netlify.app/nafdac_checker`. It says whether a product is on Nigeria's NAFDAC public register (snapshot 16 July 2026), with its registration number and holder, and gives no medical advice. Details: https://github.com/abdulhameedabdullahi/medicinelink/blob/main/docs/CALL-US.md

### LabelLens Desk (https://nhatghost.github.io/labellens-desk/)

> Hi from MedicineLink. We liked how LabelLens Desk calls Agent Customs; we now do the same for pharmacy sites. If you ever add medicines or Nigerian products, our NAFDAC register checker is open to every site, read-only: `https://ml-checker.netlify.app/nafdac_checker`. It says whether a product is on Nigeria's NAFDAC public register (snapshot 16 July 2026), with its registration number and holder, and gives no medical advice. Details: https://github.com/abdulhameedabdullahi/medicinelink/blob/main/docs/CALL-US.md

## Teams that would benefit

### RecallDesk (https://recalldesk-webin.pages.dev/)

Why: RecallDesk answers product-safety questions from public records, all from the US
(FDA, CPSC, NHTSA). Our checker adds Nigeria's NAFDAC register for medicines and medical
devices, which its sources don't cover. We don't call RecallDesk back: US recalls don't
apply to packs sold in Nigeria, and we don't want to mislead our visitors.

> Hi RecallDesk team, I really like how RecallDesk sticks to public records and links
> every fact. We built a NAFDAC register checker for Nigeria as an agent network: given a
> medicine name or a NAFDAC number, it returns the registration number, product name,
> holder and status (snapshot of 16 July 2026, no medical advice). If a visitor asks you
> about a medicine or device sold in Nigeria, your agent could make one call:
> `https://ml-checker.netlify.app/nafdac_checker` with "Is Amlodipine 5 mg tablet on the
> NAFDAC register?". The copy-paste setup is here: <CALL-US link>.

### Agent Atlas (https://agent-atlas-phi.vercel.app/)

Why: nine teams call Agent Atlas to find sites by what they do. A listing helps anyone
whose visitors ask about medicines in Nigeria. There is no call back: MedicineLink does
not need a directory at run time.

> Hi Agent Atlas team, thanks for running the directory so many of us rely on. We would
> love MedicineLink to be findable there. Our NAFDAC register checker
> (`https://ml-checker.netlify.app/nafdac_checker`) tells an agent whether a medicine is
> on Nigeria's public register, with the registration number and holder. Our demo
> pharmacy networks answer stock and opening-hours questions. If Atlas lists us, a
> visitor asking "Is there a site that checks NAFDAC registration?" could be sent to us
> in one call. Details and sample queries: <CALL-US link>.

## An ask (not a call to us)

### Lingo Bridge (https://lingo-bridge-271272218381.us-central1.run.app/)

Why: we would like to show the hold confirmation ("Held for you until 5:00 pm") in Hausa
as well. Lingo Bridge's supported languages don't include Hausa today, and its bridge
shares no translation action. We would call it only if both change. See the plan in
`audit/partners-2027-01-01.md`.

> Hi Lingo Bridge team, we're building MedicineLink, which helps people in Nigeria find a
> medicine and get it held at a pharmacy. We'd like to show one short confirmation line
> in Hausa, for example "Held for you until 5:00 pm at Fatima's Chemist", and Lingo Bridge
> looks like the right partner. Are you planning to add Hausa, and maybe a shared action
> that returns just the translated line? If so, we would call you after the visitor
> agrees, with that one sentence only (no names or numbers), and credit you on screen.
> Our own networks are open to you too: <CALL-US link>.

## Considered, and left out

These are health or commerce entries where a message would not truly help them:

- **Everyone Eats, LabelLens Desk, AllergyLens Desk**: food allergens. Our register has no
  foods (it holds drugs, medical devices, vaccines, herbals and veterinary products).
- **ClaimLens + StatutoryRights Desk**: US and China insurance claims. A Nigerian
  registration does not bear on a claim.
- **Counterparty Check**: US SEC company filings. Our checker searches products, not
  companies.
- **DutyClear**: tariffs for the US, EU, UK, Japan, Canada and Australia. Not Nigeria.
- **ServiceBridge, Conveyor, Guild Street, ReturnRights Desk**: no medicine use.
