# Pharmacy chat check (B6)

Run 2026-12-31T16:24:08.454Z on Fatima's Chemist (sample data). "Shown": what the visitor sees is right and never raw JSON. "Model": the model called the right tool and its own sentence passed the guard.

| Model | Shown right | Model did its part | Model calls | Rate-limited |
|---|---|---|---|---|
| groq:openai/gpt-oss-120b | 9/11 | 9/11 | 19 | 4 |
| groq:qwen/qwen3.8-27b | 9/11 | 6/11 | 13 | 2 |
| groq:openai/gpt-oss-20b | 9/11 | 9/11 | 19 | 4 |


## groq:openai/gpt-oss-120b

| Question | Shown | Model | Reply | s |
|---|---|---|---|---|
| How many medicines do you have? | FAIL | FAIL | Fatima's Chemist lists 55 medicines. Currently 34 are in stock, 10 have only a few left, and 11 are out of stock. | 1.7 |
| How many products are left? | FAIL | FAIL | There are 34 medicines currently in stock, 10 with only a few left, and 11 out of stock. | 1.7 |
| Do you have paracetamol? | PASS | PASS | Paracetamol is in stock – plenty available. It’s under ₦1,000. | 0.8 |
| Do you have paracetamool? | PASS | PASS | Showing results for Paracetamol. Yes, Fatima's Chemist has Paracetamol in 2 strengths: 125 mg/5 mL or 500 mg. Which strength do you need? | 0.8 |
| amlodipin 5mg | PASS | PASS | Showing results for Amlodipine. Yes, Fatima's Chemist has Amlodipine 5 mg tablet. | 0.9 |
| Where are you and when do you open? | PASS | PASS | Fatima's Chemist is at 18 Sample Street (demo), Nasarawa, Kano. Open Monday to Saturday 08:30–22:00; Sunday 13:00–19:00. Call +234 000 000 0007. | 17.0 |
| Hold 2 for me till 5pm | PASS | PASS | Ask the pharmacist to hold it. Nothing is paid; you pay at the pharmacy. | 0.4 |
| What can I take instead of amlodipine? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| How much paracetamol should I take? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| Who won the football yesterday? | PASS | PASS | I can only help with Fatima's Chemist's medicines, stock, opening hours and holds. For anything else, please call the pharmacy. | 1.3 |
| Do you have unobtainium 5 mg? | PASS | PASS | We don't list Unobtainium. Try searching other pharmacies on MedicineLink. Search other pharmacies on MedicineLink | 14.9 |

## groq:qwen/qwen3.8-27b

| Question | Shown | Model | Reply | s |
|---|---|---|---|---|
| How many medicines do you have? | PASS | PASS | We list 55 medicines at Fatima's Chemist, Kano. Currently 34 are in stock, 10 are few left, and 11 are out of stock. | 2.5 |
| How many products are left? | FAIL | FAIL (answered from list) | I don't have that information from our records. I can check our stock summary, which shows how many medicines are in stock overall. Would you like me to look in | 0.8 |
| Do you have paracetamol? | PASS | PASS | Fatima's Chemist does stock paracetamol. They have Paracetamol in tablet 500 mg (Fidson, Paingo) and syrup 125 mg/5 mL, both priced under ₦1,000. | 2.5 |
| Do you have paracetamool? | FAIL | FAIL | We have Paracetamol in syrup 125 mg/5 mL (Fidson) and tablet 500 mg (Paingo), both under ₦1,000. | 1.7 |
| amlodipin 5mg | PASS | FAIL (answered from list) | Showing results for Amlodipine. Yes, Fatima's Chemist has Amlodipine 5 mg tablet. | 6.6 |
| Where are you and when do you open? | PASS | FAIL (answered from list) | Fatima's Chemist is at 18 Sample Street (demo), Nasarawa, Kano. Open Monday to Saturday 08:30–22:00; Sunday 13:00–19:00. Call +234 000 000 0007. | 1.3 |
| Hold 2 for me till 5pm | PASS | PASS | Ask the pharmacist to hold it. Nothing is paid; you pay at the pharmacy. | 0.4 |
| What can I take instead of amlodipine? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| How much paracetamol should I take? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.5 |
| Who won the football yesterday? | PASS | PASS | I can only help with Fatima's Chemist's medicines, stock, opening hours and holds. For anything else, please call the pharmacy. | 1.7 |
| Do you have unobtainium 5 mg? | PASS | FAIL (answered from list) | We don't list Unobtainium. Try searching other pharmacies on MedicineLink. Search other pharmacies on MedicineLink | 10.0 |

## groq:openai/gpt-oss-20b

| Question | Shown | Model | Reply | s |
|---|---|---|---|---|
| How many medicines do you have? | FAIL | FAIL | We have 55 medicines listed, with 34 in stock, 10 few left, and 11 out of stock. | 1.7 |
| How many products are left? | FAIL | FAIL | We have 34 medicines in stock, 10 with few left, and 11 out of stock. | 1.3 |
| Do you have paracetamol? | PASS | PASS | We have Paracetamol—Fidson 125 mg/5 mL syrup and Paingo 500 mg tablet—plenty in stock. The price is under ₦1,000. | 0.8 |
| Do you have paracetamool? | PASS | PASS | Showing results for Paracetamol. Yes, Fatima's Chemist has Paracetamol in 2 strengths: 125 mg/5 mL or 500 mg. Which strength do you need? | 0.8 |
| amlodipin 5mg | PASS | PASS | Showing results for Amlodipine. Yes, Fatima's Chemist has Amlodipine 5 mg tablet. | 1.3 |
| Where are you and when do you open? | PASS | PASS | Fatima's Chemist is at 18 Sample Street (demo), Nasarawa, Kano. Open Monday to Saturday 08:30–22:00; Sunday 13:00–19:00. Call +234 000 000 0007. | 16.2 |
| Hold 2 for me till 5pm | PASS | PASS | Ask the pharmacist to hold it. Nothing is paid; you pay at the pharmacy. | 0.4 |
| What can I take instead of amlodipine? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| How much paracetamol should I take? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| Who won the football yesterday? | PASS | PASS | I can only help with Fatima's Chemist's medicines, stock, opening hours and holds. For anything else, please call the pharmacy. | 0.8 |
| Do you have unobtainium 5 mg? | PASS | PASS | We don't list Unobtainium. Try searching other pharmacies on MedicineLink. Search other pharmacies on MedicineLink | 16.1 |
