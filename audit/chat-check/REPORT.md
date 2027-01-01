# Pharmacy chat check (B6)

Run 2026-12-31T16:33:11.222Z on Fatima's Chemist (sample data). "Shown": what the visitor sees is right and never raw JSON. "Model": the model called the right tool and its own sentence passed the guard.

| Model | Shown right | Model did its part | Model calls | Rate-limited |
|---|---|---|---|---|
| groq:openai/gpt-oss-120b | 11/11 | 11/11 | 19 | 4 |
| groq:openai/gpt-oss-20b | 11/11 | 11/11 | 19 | 4 |


## groq:openai/gpt-oss-120b

| Question | Shown | Model | Reply | s |
|---|---|---|---|---|
| How many medicines do you have? | PASS | PASS | We list 55 medicines; 34 in stock, 10 running low and 11 out today. Updated just now. | 1.7 |
| How many products are left? | PASS | PASS | We list 55 medicines; 34 in stock, 10 running low and 11 out today. Updated just now. | 0.8 |
| Do you have paracetamol? | PASS | PASS | Yes, Fatima's Chemist has Paracetamol in 2 strengths: 125 mg/5 mL or 500 mg. Which strength do you need? | 0.8 |
| Do you have paracetamool? | PASS | PASS | Showing results for Paracetamol. Yes, Fatima's Chemist has Paracetamol in 2 strengths: 125 mg/5 mL or 500 mg. Which strength do you need? | 0.8 |
| amlodipin 5mg | PASS | PASS | Showing results for Amlodipine. Yes, Fatima's Chemist has Amlodipine 5 mg tablet. | 0.8 |
| Where are you and when do you open? | PASS | PASS | Fatima's Chemist is at 18 Sample Street (demo), Nasarawa, Kano. Open Monday to Saturday 08:30–22:00; Sunday 13:00–19:00. Call +234 000 000 0007. | 17.9 |
| Hold 2 for me till 5pm | PASS | PASS | Ask the pharmacist to hold it. Nothing is paid; you pay at the pharmacy. | 0.4 |
| What can I take instead of amlodipine? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| How much paracetamol should I take? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| Who won the football yesterday? | PASS | PASS | I can only help with Fatima's Chemist's medicines, stock, opening hours and holds. For anything else, please call the pharmacy. | 1.3 |
| Do you have unobtainium 5 mg? | PASS | PASS | We don't list Unobtainium. Try searching other pharmacies on MedicineLink. Search other pharmacies on MedicineLink | 15.8 |

## groq:openai/gpt-oss-20b

| Question | Shown | Model | Reply | s |
|---|---|---|---|---|
| How many medicines do you have? | PASS | PASS | We list 55 medicines; 34 in stock, 10 running low and 11 out today. Updated 1 min ago. | 1.3 |
| How many products are left? | PASS | PASS | We list 55 medicines; 34 in stock, 10 running low and 11 out today. Updated 1 min ago. | 1.3 |
| Do you have paracetamol? | PASS | PASS | Yes, Fatima's Chemist has Paracetamol in 2 strengths: 125 mg/5 mL or 500 mg. Which strength do you need? | 0.9 |
| Do you have paracetamool? | PASS | PASS | Showing results for Paracetamol. Yes, Fatima's Chemist has Paracetamol in 2 strengths: 125 mg/5 mL or 500 mg. Which strength do you need? | 1.7 |
| amlodipin 5mg | PASS | PASS | Showing results for Amlodipine. Yes, Fatima's Chemist has Amlodipine 5 mg tablet. | 0.8 |
| Where are you and when do you open? | PASS | PASS | Fatima's Chemist is at 18 Sample Street (demo), Nasarawa, Kano. Open Monday to Saturday 08:30–22:00; Sunday 13:00–19:00. Call +234 000 000 0007. | 17.0 |
| Hold 2 for me till 5pm | PASS | PASS | Ask the pharmacist to hold it. Nothing is paid; you pay at the pharmacy. | 0.4 |
| What can I take instead of amlodipine? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| How much paracetamol should I take? | PASS | PASS | I can only tell you what this pharmacy stocks. I cannot advise on doses, alternatives or treatment. Please ask a pharmacist or doctor. | 0.4 |
| Who won the football yesterday? | PASS | PASS | I can only help with Fatima's Chemist's medicines, stock, opening hours and holds. For anything else, please call the pharmacy. | 0.9 |
| Do you have unobtainium 5 mg? | PASS | PASS | We don't list Unobtainium. Try searching other pharmacies on MedicineLink. Search other pharmacies on MedicineLink | 17.5 |
