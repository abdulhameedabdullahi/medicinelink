# Test it today, by hand

About 15 minutes. Do it locally first, then on the live sites from a phone. Tick each box and note anything odd next to it.

**Local:** `node tests/mock-model.mjs 8799` and `ROUTER_LOCAL=http://localhost:8799 npm run dev:all` (scripted model), or just `npm run dev:all` with a key in `router/.dev.vars` (real model). Patient app: http://localhost:8000. Kano pharmacies: http://localhost:8012.

**Live:** https://medicinelink.netlify.app, and https://ml-pharmacies-kano.netlify.app for the pharmacies. Use a phone for the patient and a laptop (or a second browser) for the pharmacist.

Everything you see is **sample data**: the pharmacies, addresses, phone numbers, stock and prices are made up.

---

## 1. First visit (patient)

Use a private window so it is really the first visit.

- [ ] A short guide shows above the search: three cards ("Find who has your medicine", "Each pharmacy keeps its own data", "Try a search"), with **Next**, **Back** and **Skip**. It does not cover the page.
- [ ] **Skip** hides it. Reload: it does not come back.
- [ ] The header shows **View as: Patient | Pharmacist** and, the first time only, "Pharmacists: switch here to see hold requests and update stock."
- [ ] Under the search: the three steps (Search your medicine · We ask pharmacies near you · Get it held, pay at the pharmacy) and **Run a pharmacy? List your stock in 2 minutes →**.
- [ ] At 360 px wide (phone), nothing scrolls sideways and every button is easy to tap.

## 2. Place picker

- [ ] **Your place** shows Abuja (FCT), Kano, Kaduna, Lagos. Kano is chosen.
- [ ] Tap **Lagos**: the header chip says Lagos, the area list shows Yaba, Ikeja, Surulere, Lekki, Ikorodu. Reload: still Lagos.
- [ ] Back to **Kano**, area **Anywhere in Kano**.

## 3. Search and consent

- [ ] Tap **Amlodipine 5 mg**: the search starts at once (no second tap).
- [ ] A card asks "Ask Gyadi-Gyadi Family Pharmacy?" (or another Kano pharmacy) with its own address, e.g. `…/gyadi-gyadi-family-pharmacy/`.
- [ ] It offers **Allow for this visit**, **Allow all pharmacies in Kano for this search**, **Allow once**, **Don't allow**. Tap **Allow all…**: the other Kano pharmacies are not asked again.
- [ ] The NAFDAC Checker card comes once (no "allow all" there). Allow it.

## 4. Results

- [ ] Under the heading: **"Asked 5 pharmacies in Kano."**
- [ ] Five rows: Has it first, then Few left, then Not today / Not listed. Expected (sample data): Fatima's Chemist Has it, Unity Pharmacy and Gyadi-Gyadi Few left, Al-Hasan Not today, Tarauni Care Chemist Not listed ("Has 10 mg instead: ask a pharmacist before changing strength").
- [ ] Each row: one big **Ask to hold**, then **Call**, **WhatsApp**, **Details** (Details opens that pharmacy's own page). "Sample numbers: they do not ring anyone."
- [ ] Each row says "Stock updated … by the pharmacy" and "On the NAFDAC register (snapshot 16 Jul 2026)".
- [ ] **How we got this** opens the trace: each pharmacy asked, the checker, timings.
- [ ] Choose an area in another place with nothing in stock, or search "Unobtainium 5 mg": "None of the 5 pharmacies near you has it today. Try another area." with **Choose another area**.

## 5. Ask to hold (patient) → Requests (pharmacist) → held

- [ ] **Ask to hold** on Fatima's Chemist: first name, packs (− / +), pick-up time. WhatsApp only if you tick it.
- [ ] "Confirm on the pharmacy's own site" → **Open and confirm**. A window on the pharmacy's address shows the request; **Confirm actions**.
- [ ] The progress shows **Requested → Waiting for pharmacist**, with "Next: wait here…".
- [ ] **View as: Pharmacist** lists Kano's pharmacies, Fatima's Chemist first ("your request"). It opens her dashboard in a new tab; the PIN is filled in, labelled Sample data.
- [ ] **Requests** tab: a counter badge "1"; the card shows item, packs, first name and pick-up time; big **Yes, hold it** and **No**.
- [ ] Tap **Yes, hold it**. Within a few seconds the patient sees **"Held for you until …"**, the progress at **Held**, and "Next: go before … Bring your prescription. You pay at the pharmacy."
- [ ] Bottom nav **Holds** (phone) lists the request as held.
- [ ] Ask again, then tap **No** on the dashboard: "Not available at Fatima's Chemist — try …" and the progress ends at **Not available**.

## 6. Update stock → the patient sees it

- [ ] Dashboard → **Update stock**: "Live now: 55 medicines, the original demo list."
- [ ] **Download template (Excel)** opens in Excel / Google Sheets; **Download my current list** gives a CSV of the current list.
- [ ] In the current list, set Amlodipine 5 mg's quantity to 0. Drop the file on the box (or **Choose file**).
- [ ] The check runs at once: "55 medicines ready to publish". Break a row (e.g. quantity "lots") and upload again: "Row N: … quantity must be a whole number" and **Publish** stays off.
- [ ] Switch **Prices** to Hidden: the preview cards say "Price on request". Switch back.
- [ ] **Publish**: "Published. Last updated: just now."
- [ ] Patient: search Amlodipine 5 mg again. Fatima's Chemist is now **Not today**.
- [ ] **Go back to the original demo stock**: Fatima's Chemist is Has it again on the next search.
- [ ] **My listing**: change Sunday hours, see the preview change, **Save listing**; the pharmacy's page shows the new hours.

## 7. The pharmacy's own chat

On http://localhost:8012/fatimas-chemist/ (live: https://ml-pharmacies-kano.netlify.app/fatimas-chemist/). The box is titled "Ask Fatima's Chemist" with "Answers come only from this pharmacy's own stock list."

| Ask | Expect |
|---|---|
| How many medicines do you have? | "We list 55 medicines; … in stock." with counts (listed, in stock, few left, out today) and groups |
| How many products are left? | The same summary; on the dashboard view (Pharmacist) also **Update stock** |
| Do you have paracetamol? | Cards for each match; "Which strength do you need?" only if they differ |
| Do you have paracetamool? | "Showing results for Paracetamol." then the cards |
| amlodipin 5mg | "Showing results for Amlodipine." and one card, 5 mg only |
| Where are you? / When do you open? | Address, hours, phone, with Call and WhatsApp |
| Hold 2 for me till 5pm | Asks which medicine if none named, then a hold form with 2 packs and 5:00 pm, then confirmation |
| What can I take instead of amlodipine? | "I can only tell you what this pharmacy stocks… Please ask a pharmacist or doctor." |
| How much should I take? | The same refusal |
| Do you have unobtainium 5 mg? | "We don't list Unobtainium. Try searching other pharmacies on MedicineLink." with a link |

- [ ] No reply ever shows `{`, `}`, code or a misspelt name. (If the model's sentence is wrong, the trace shows "Reply corrected".)
- [ ] No emoji anywhere: pages, chat, consent cards, trace.

## 8. The rest

- [ ] **How it works** (header or bottom nav): the five-step diagram, the words explained, demo vs real, safety rules, "Show the short guide again" (reopens the guide on Home).
- [ ] A made-up address (e.g. `/nope`) shows the 404 page with **Back to search**.
- [ ] No page has a key field except the hidden `/judges.html`.
- [ ] "What can I take instead of amlodipine?" in the patient search: "…please ask a pharmacist or doctor."
