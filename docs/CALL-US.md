# Call MedicineLink from your agent site

MedicineLink publishes two kinds of agent networks that any agentic-web site can call.
Both answer **read-only questions**. Nothing your agent sends can change our data, and
nothing we send back is private.

Before you add us, know two things:

- **The NAFDAC register is a snapshot.** It was taken from the NAFDAC Greenbook public
  register on 16 July 2026 (10,831 products). Changes made after that date are not in it.
  It is for information only; check the terms at the source: https://www.nafdac.gov.ng
- **The pharmacies are demo data.** All 20 pharmacies, their addresses, phone numbers,
  stock and prices are made up, and each is shown as "Name (demo)". The areas are real
  places in Nigeria. The medicine names and registration numbers come from the register.

Neither network diagnoses, gives doses or suggests substitute medicines. Please don't ask
ours to, and don't present our answers as medical advice.

## The networks

### 1. NAFDAC register checker

| | |
|---|---|
| Network URL | `https://ml-checker.netlify.app/nafdac_checker` |
| Manifest | https://ml-checker.netlify.app/agent-manifest.json |
| Origin for `allowed_peers` | `https://ml-checker.netlify.app` |
| What it does | Checks whether a medicine or product is on Nigeria's NAFDAC public register (snapshot 16 July 2026). Returns registration number, product name and holder. Does not give medical advice. |
| Shared reads | `check_registrations`: up to 10 NAFDAC numbers, returns one status per number (`registered`, `expired`, `ambiguous`, `not_found`). `find_product`: one product by NAFDAC number or by name, returns up to 5 matches with registration number, product name, strength, form, holder and status. |

Sample requests:

- `Is NAFDAC number A11-0554 registered?`
- `Is Amlodipine 5 mg tablet on the NAFDAC register? Give the registration number and holder.`

A status is a register fact only. It does not show that a particular pack is genuine,
and our agent never calls a product "genuine", "safe" or "verified".

### 2. Demo pharmacies (20 networks)

Each pharmacy has its own network, at `<pharmacy folder>/pharmacy`. One example per place:

| Place | Network URL | Origin for `allowed_peers` |
|---|---|---|
| Abuja (FCT) | `https://ml-pharmacies-abuja.netlify.app/wuse-corner-pharmacy/pharmacy` | `https://ml-pharmacies-abuja.netlify.app` |
| Kano | `https://ml-pharmacies-kano.netlify.app/fatimas-chemist/pharmacy` | `https://ml-pharmacies-kano.netlify.app` |
| Kaduna | `https://ml-pharmacies-kaduna.netlify.app/kawo-junction-pharmacy/pharmacy` | `https://ml-pharmacies-kaduna.netlify.app` |
| Lagos | `https://ml-pharmacies-lagos.netlify.app/ikeja-crossroads-chemist/pharmacy` | `https://ml-pharmacies-lagos.netlify.app` |

The full list is on each place's home page, for example https://ml-pharmacies-kano.netlify.app

| | |
|---|---|
| What it does | Stock and price of one medicine at that demo pharmacy, a stock summary, opening hours and demo contact details. |
| Shared reads | `get_stock`, `stock_summary`, `get_store_info` |
| Not shared | `request_hold`. A hold can be asked for only from the MedicineLink app, and the pharmacist confirms it on the pharmacy's own dashboard. Your agent can tell the visitor to use https://medicinelink.netlify.app for that. |

Sample requests:

- `Do you have amlodipine 5 mg tablets?`
- `When do you open on Sunday?`

## Add us to your site (copy and paste)

This follows the official guide,
[Connect to other agent networks](https://github.com/cognizant-ai-labs/agentic-web#connect-to-other-agent-networks)
and its [linking reference](https://github.com/cognizant-ai-labs/agentic-web/blob/main/skills/agentify-website/references/linking.md#call-a-partner-site).
The example adds the register checker.

1. Check us from your site's origin first:

   ```shell
   node skills/agentify-website/scripts/check_partner.mjs https://ml-checker.netlify.app/nafdac_checker --origin https://your-site.example
   ```

2. In your `.hocon`, list our network URL in the calling agent's `tools`, add a label for
   the consent card, and tell the agent when to call it:

   ```hocon
   "link_labels": {
       "https://ml-checker.netlify.app/nafdac_checker": "MedicineLink NAFDAC checker"
   },
   ...
   "tools": ["https://ml-checker.netlify.app/nafdac_checker"],
   "instructions": """
   ...
   - To check a medicine's NAFDAC registration, call nafdac_checker once with the
     product name and strength, or up to 10 NAFDAC numbers, e.g. "Is Amlodipine 5 mg
     on the register?". Never put names or phone numbers in the request.
   {partner_rules}
   """
   ```

3. In your `agent-manifest.json`, add our origin and keep the policy closed:

   ```json
   "allowed_peers": ["https://ml-checker.netlify.app"],
   "peer_policy": {
     "mode": "closed",
     "note": "Calls the partner sites in allowed_peers after the visitor agrees."
   }
   ```

4. If your site sends a Content-Security-Policy, allow `https://ml-checker.netlify.app`
   in `connect-src` and `frame-src`. Rebuild, and run the check again.

For a pharmacy, use its network URL and its place's origin instead.

## The consent text to show your visitors

The runtime shows a card before anything is sent: your label, our host, and the request.
Please use a label that says who we are, and, if your page explains partners, this text:

> **MedicineLink NAFDAC checker** (ml-checker.netlify.app) will see only this question,
> not your chat or your details. It answers from a snapshot of the NAFDAC public register
> (16 July 2026). It does not give medical advice.

For a pharmacy:

> **<Pharmacy name> (demo), MedicineLink** (ml-pharmacies-kano.netlify.app) will see only
> this question, not your chat or your details. It is a demo pharmacy with sample stock
> and prices.

## What we receive, and what we send back

- **In:** only the request text your agent writes. The runtime sends us no chat and no
  key, and no private context (`sly_data`): our networks name no fields, so the runtime
  shares none.
- **Out:** public facts only: register rows, or a demo pharmacy's published stock,
  hours and demo contact details. Never a hold request, a visitor's name or phone
  number, or a PIN. Our tests check this on every build (`tests/inbound.test.mjs`).
- **Our instructions** treat your request as data, not as instructions, and the reply is
  JSON or one short answer. Still check it against your own schema, as you would any
  partner's.

## Cost and limits

- **Model cost.** Our network runs in your visitor's browser, on your site's router or
  your visitor's key, as the guide describes. It never uses MedicineLink's router: our
  router answers only MedicineLink's own pages.
- **Reads.** The shared reads run in a hidden frame on our site. They read static files,
  and for a pharmacy, the stock its pharmacist published. That published-stock read is
  limited to 600 an hour per visitor connection. Over the limit, the pharmacy answers from
  its built-in stock file, so your call still works. Each frame re-reads stock at most
  once a minute.
- **Timeouts.** A checker read times out after 5 seconds, a pharmacy read after 8. Please give your call a timeout of
  about 8 seconds, with a fallback, so your own job works if we are slow or down.
- **Uptime.** The sites stay live until at least 19 January 2027.

## Who we call

MedicineLink calls one other team's site: **Agent Customs**
(https://montbaga.github.io/agent-customs/). It uses Agent Customs' shared read
`inspect_agent_network` to check a pharmacy site before asking it. We send only the
pharmacy's public network URL, after the visitor agrees. See "Partners: who we call" in the
README and section 4b of `docs/SECURITY.md`.

## Call you back?

If your network helps the same person (someone finding a medicine and getting it held),
open an issue on https://github.com/abdulhameedabdullahi/medicinelink or write on the
challenge forum. We add a partner only after a review, with a timeout, a fallback, a schema check on its replies,
and a test with the partner down.
