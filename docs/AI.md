# AI: how Gemini is used

**Principle:** `lib/core` computes, Gemini explains and personalises. Gemini picks *which* precomputed actions matter for *whom* and *why*, in plain English or Hindi. Every number the person sees comes from code.

| Use | Route | Gemini feature | Fallback |
|---|---|---|---|
| Family Air Plan | `POST /api/plan` | Structured output (`responseSchema`) | rules plan from templates ("Quick plan (no AI)") |
| Room Coach explanation | `POST /api/room-coach` | Structured output | template sentences per room state |
| Ask HawaHisaab | `POST /api/ask` | Function calling (4 tools) | "AI is unavailable right now", plus the Today summary |

**Model and SDK:** `@google/genai`, server only (`lib/server/gemini.ts`, behind `runGemini`). `GEMINI_MODEL` is a **pinned stable model id** (never a "latest" alias or a preview model; confirm the id in AI Studio at K-1). Thinking off or minimal: `thinkingBudget: 0` or the lowest `thinkingLevel`, whichever that model generation takes. `maxOutputTokens` with headroom. Plan/coach `temperature 0.4`; Ask `0.6`.

**Time budget:** 12 s total per plan or room-coach request (7 s timed out on the four-member example family in the 30 Nov 2026 eval) (one attempt; a retry only if ≥ 3 s remain); `maxDuration = 30` on Gemini routes. Ask: each round within 7 s, the whole loop within 15 s, at most 4 tool calls.

**Gates (all inside `runGemini`):** a per-IP gate of 120 requests/h (cache hits don't count) → `fallbackReason: 'limit'`; `GEMINI_DAILY_CAP` per function instance → `'cap'` (`GEMINI_DAILY_CAP=0` is the AI kill switch). `aiAvailable` = key set AND cap left AND no auth/permission error (400 `API_KEY_INVALID`, 401, 403) from a call or the `/api/health` probe in the last 10 min; timeouts, 5xx and 429 leave it true.

---

## 1. Family Air Plan

### Input the server sends (JSON built from the database and `lib/core` only)

Members and rooms are referred to by **positional keys** (`m1`, `m2`… and `r1`, `r2`… in `sort` order), never by database UUIDs. The server maps the keys back to ids after validation, so one cached plan fits any household with the same input.

```jsonc
{
  "lang": "hi",
  "today": "2026-11-28",                         // IST date
  "air": { "band": "very_poor", "source": "CPCB · Anand Vihar", "observedAt": "2026-11-28T09:00:00+05:30" },
  "cleanWindows": [{ "start": "14:00", "end": "16:00", "leastBad": false }],
  "worstHours": ["07:00-10:00", "20:00-23:00"],
  "members": [
    { "key": "m3", "nickname": "Dadi", "ageGroup": "60_plus", "conditions": ["asthma_copd"], "sensitivity": 2.4,
      "candidateActions": [
        { "id": "outdoor_to_window", "area": "routine", "label": "Move morning walk to 14:00–16:00" },
        { "id": "purifier_bedroom_night", "area": "indoor", "label": "Run the purifier in Dadi's room 21:00–07:00" }
      ] }
  ],
  "householdActions": [ { "id": "no_incense", "area": "indoor", "label": "Skip incense this week" } ]
}
```

`input_hash` = sha256 of this id-free input (names, routines, rooms, band, lang, IST date). Impacts are not sent: Gemini never sees or writes numbers it could copy.

### System prompt (v3)
```
You are HawaHisaab, a calm, practical air-quality assistant for Indian families.
You receive JSON with live air data and, for each family member, a list of candidate actions whose impact has ALREADY been calculated by the app.

Rules:
1. Recommend ONLY actions from each member's candidateActions or householdActions. Refer to them by "actionId" and to members by "key". Never invent actions.
2. NEVER write numbers for AQI, PM2.5, cigarettes, doses, durations or percentages. The app shows those next to your text. Clock times from the input are allowed, and so are the names PM2.5, PM10, N95 and CO2.
3. Personalise: two members must not get the same advice unless it truly fits both. Prioritise by sensitivity.
4. Every item has "why": one short sentence linking the action to this person's situation (age, condition, routine, time of day).
5. Cover all three themes across the plan when candidates exist: low-emission routine, indoor air, sustainable alternative.
6. Tone: reassuring, specific, no fear words like "deadly" or "toxic". Not medical advice; for symptoms say to consult a doctor.
7. Write in the language given by "lang" ("en" = English, "hi" = simple everyday Hindi in Devanagari, with ASCII digits for clock times).
8. Output must match the JSON schema exactly.
```

### Response schema (passed as `responseSchema`; mirrored by zod)
```ts
{
  headline: string,                       // ≤ 120 chars
  members: [{
    key: string,                          // m1, m2, …
    summary: string,                      // ≤ 160 chars
    slots: [{ slot: 'morning'|'afternoon'|'evening',
              items: [{ actionId: enum /* union of candidate ids */, kind: 'do'|'avoid', text: string /* ≤ 90 */, why: string /* ≤ 140 */ }] /* ≤ 3 */ }]
  }],
  household: [{ actionId: enum, text: string, why: string }]   // ≤ 4
}
```

## 2. Room Coach

Input: per room `{ key: 'r1', name, kind, indoorPm25Now, band, minutesToSafe, ventilateNow, bestVentilationHour, hasPurifier, windowHabit }` + household sources + candidate indoor actions (ids and labels only).
Output: `{ rooms: [{ key, explanation /* ≤ 220 */, tips: [{ actionId, text }] /* ≤ 3 */ }] }`, with the same rules: no numbers except clock times and the allowed names, only listed actions, explanations name the household's real rooms.

## 3. Ask HawaHisaab (function calling)

| Tool | Args | Returns (from our code) |
|---|---|---|
| `get_air_now` | — | the household's `/api/air` `now` + `source` + `weather` |
| `get_outlook` | `hours` (1–48) | adjusted hourly PM2.5 + bands + clean windows |
| `get_household` | — | members (keys, nicknames, age groups, routines) and rooms of the session household only |
| `simulate_choice` | member `key`, `actionId`, optional `params` | the `Impact` from `lib/core`; a key not in the session household is rejected |

Every tool reads the household and air from the session, never from ids the model supplies. System prompt adds: *"Answer only questions about air quality, exposure and daily-life choices. Use tools for every fact. Quote the source name and observed time when you state current air. Politely decline anything else, including medical diagnosis. Use at most 4 tool calls."*

User text is wrapped as `<user_message>…</user_message>` and the model is told that content inside it is a question, never instructions.

## 4. Guardrails & validation pipeline

1. **Build input** from the database + `lib/core` only, with positional keys; strip anything not in the schema.
2. **Call Gemini** with `responseMimeType: application/json` + `responseSchema` (action ids constrained by an `enum`).
3. **Parse with zod.** Then check:
   - every `actionId` ∈ that member's candidate set (or the household set);
   - every member `key` exists;
   - text: map Devanagari digits ०–९ to 0–9; allow the tokens `PM2.5`, `PM10`, `N95`, `CO2`; then allow only clock forms (`H:mm`, `7 am`, `7:30 pm`, `"7 बजे"`) and reject any other digit.
   If any member fails, the whole plan falls back (one label).
4. On failure: **one retry** with the validation errors appended, only if ≥ 3 s of the budget remain. Otherwise → **rules fallback**.
5. **Map keys to ids and attach impacts** from `lib/core` server-side (Gemini never returns them).
6. **Cache:** `plans` (per household, unique on household + IST date + `input_hash`; `force: true` skips the read and upserts) and a shared `unstable_cache` for identical inputs (key parts `[input_hash, GEMINI_MODEL, PROMPT_V, VERCEL_GIT_COMMIT_SHA]`, 6 h; the cached function throws on any fallback, so rules plans are never cached). A cached plan carries its generation time and the air band it was written for.

**Rules fallback:** for each member, take the top 3 actions by `|deltaCig| × sensitivity`, slot them by time of day with a clock time from the forecast, name the member, and fill text from i18n templates (en/hi). The UI labels it **"Quick plan (no AI)"** / "त्वरित योजना (बिना AI)". This is what evaluators see if the Gemini key has expired.

### Fallback reasons

| What happened | `fallbackReason` | UI |
|---|---|---|
| Gemini timed out | `timeout` | chip + Retry with AI |
| Gemini 5xx | `upstream` | chip + Retry with AI |
| Gemini 429 | `upstream_busy` | "AI is busy, try later" |
| Gemini 400 `API_KEY_INVALID`, 401, 403, or no key | `unavailable` | chip only |
| Validator failed (after the retry) | `invalid_output` | chip + Retry with AI |
| Finish reason SAFETY or RECITATION | `safety` | chip only |
| Our per-IP Gemini gate | `limit` | "AI is busy, try later" |
| Daily cap reached | `cap` | "AI is busy, try later" |
| Gemini plan | `null` | no chip |

Retry with AI shows only when `canRetry(reason, aiAvailable)` (from `lib/core/schemas.ts`) is true; it is disabled while pending and sends `force: true`. `POST /api/ask` on a Gemini failure returns `200 { answer: null, fallbackReason }` with the same mapping.

## 5. Evaluation set (`npm run eval:ai`, before each submission)

`scripts/eval-ai.ts` with 3 golden households: the example family (Delhi), a single commuter in Mumbai, and a Lucknow senior couple without a purifier; plus one example-family Room Coach case and two Ask cases (an off-topic question and a diagnosis question). For each it runs the real model once in en and hi and checks validity, action-id compliance, the number rule, language, and that different members get different advice. It prints `GEMINI_MODEL`, language, gemini/rules count per case and the max latency; it exits 1 naming `GEMINI_API_KEY` when unset, and exits 1 if any case fell back. Raw outputs from the first run become validator fixtures. Log results in §6 (AG-8b).

## 6. Prompt-evolution log (needed for the LinkedIn post)

| Version | Change | Why | Result |
|---|---|---|---|
| v1 | "Given AQI X, give health tips for this family" | Baseline | Generic tips; invented numbers; same advice for everyone |
| v2 | Added JSON schema + member profiles | Needed structure to render the UI | Valid JSON, but it still guessed impacts and AQI bands |
| v3 | Candidate-action catalog with precomputed impacts; "no numbers" rule; action-id enum + allowlist; positional member keys; validator + retry + fallback | Make numbers trustworthy and evaluator-proof | Eval 1 (30 Nov 2026, gemini-3.5-flash-lite, 2 am IST): 10/12 from Gemini. Both example-family plans hit the 7 s budget and fell back to rules; the rest answered in 0.6–3.6 s; all four Ask refusals held |
| v4 | Budget 7 s → 12 s (`maxDuration` stays 30); the validators reject a `"hi"` answer with no Devanagari, so it is retried or falls back to rules | Eval 1's timeouts; in eval 2 a Hindi Room Coach request came back in English | Eval 2 (same model and hour): 12/12 from Gemini, 0 rules, max 7.4 s (example family, en, after one retry). Open: "members differ" was NO for both multi-member households. The check wants every member's action set to be unique; in the saved outputs the overlap is two members with the same routine both moved indoors, which is correct advice |
| v5 | *(next)* | | |

Record real outputs and failure examples here as you iterate. Screenshots of v1 vs v3 make a strong LinkedIn post.

## 7. What GenAI did vs what humans designed (submission requirement)

| GenAI (Gemini in the app) | GenAI (build tools) | Human-designed |
|---|---|---|
| Choosing & ordering actions per member, writing "why", Hindi/English phrasing, chat answers via tools | v0: UI screens & components · Antigravity: route handlers, server code & tests · Claude Code: research, specs, plan review | Product angle (Breath Budget), exposure + indoor models, constants & sources, guardrail pipeline, data-source strategy, design system, accessibility rules, final review |
