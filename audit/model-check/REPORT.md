# Router model check — 30 Dec 2026

Keys: one OpenRouter key (free tier: $0 credit, 50 free-model calls a day) and one Groq
key (free tier). Every OpenRouter call sends `provider: { data_collection: "deny" }`.
No Gemini / Google AI Studio model was tried (user rule: its free terms let Google use
prompts and have people read them).

## 1. One tool call ("Does the pharmacy have Amlodipine 5 mg?", one tool)

| Model | Result |
|---|---|
| `z-ai/glm-5.3:free` | HTTP 429, host busy (passes the data policy) |
| `nvidia/nemotron-3-ultra-550b-a55b:free` | Refused: no host matching the data policy (free host trains on prompts) |
| `nvidia/nemotron-3.5-super-vl:free` | Refused: same |
| `nvidia/nemotron-3.5-lightning:free` | Refused: same |
| `prime-intellect/intellect-4:free` | Refused: same |
| `particle-ai/particle-1:free` | Refused: same |
| `recursive/flint-v1.1:free` | Tool call ✔ (6.8 s) |
| `scaledown/toolcall:free` | Tool call ✔ (15.4 s) |
| `openrouter/free` | Tool call ✔ (picked Flint) |
| Groq `openai/gpt-oss-120b` | Tool call ✔ (1.1 s) |
| Groq `openai/gpt-oss-20b` | Tool call ✔ (0.6 s) |
| Groq `qwen/qwen3.8-27b` | Tool call ✔ (0.5 s) |
| `anthropic/claude-haiku-5.5`, `openai/gpt-6-luna` | Not run: the account has $0 credit |

## 2. Full search in the real patient app (`tests/browser/model-check.mjs`)

Search "Amlodipine 5 mg", allow every pharmacy. PASS needs the three pharmacies' rows
with their files' availability, tool calls, and the rows matched to the pharmacies.
The runtime gives each message 90 seconds.

| Model | Result | What happened |
|---|---|---|
| `recursive/flint-v1.1:free` | **FAIL** | Answered in text without calling any tool (1 call). A silent wrong answer: removed from the chain. |
| `z-ai/glm-5.3:free` | **FAIL** | HTTP 429 again: its free host was busy all day. |
| `scaledown/toolcall:free` | **FAIL** | 4 tool calls, but ~15 s a call: past the time limit. Removed. |
| Groq `gpt-oss-120b` alone | **FAIL** | 7/9 calls ok, then the free tier's 8,000 tokens-a-minute limit. |
| Groq `gpt-oss-20b` alone | **FAIL** | Same limit (4/6 ok). |
| Groq `qwen3.8-27b` alone | **FAIL** | Same limit (6/13 ok). |
| Groq ×3, router waits out 429 on the same model | **FAIL** | 20/30 ok; past 90 s ("Some pharmacies did not respond"). |
| Groq ×3, router moves on first, waits only when all are busy | **FAIL** | 20/33 ok; past 90 s. |
| same, second run | **FAIL (nearly)** | Finished in 30 s with the right availability (Has it · Few left · Not today), but the model renamed the pharmacies ("Fatima's Chemist, Kano", "pharmacy_1"), so rows could not be matched to the pharmacies' files and showed as "not verified". |

**No model passed a full search on free tiers today.** Causes: the one data-safe free
OpenRouter model's host was busy all day; Groq's free tier allows 8,000 tokens a
minute per model, and a search sends ~20 calls of 1.5k–3k tokens within the 90 seconds.

## What would make it pass

- **$10 of OpenRouter credit**: unlocks the paid slot (`anthropic/claude-haiku-5.5`,
  ~$0.01 a search, capped at $2 a day) and raises free calls from 50 to 1,000 a day.
  Then re-run: `node tests/browser/model-check.mjs --models chain:all`.
- Or **Groq's Dev tier** (pay as you go): much higher per-minute limits for the same models.
