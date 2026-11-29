# ENV & KEYS

> **Never paste keys into chat, issues, commits, screenshots or the demo video.** Values go only in `.env.local` (git-ignored) and in Vercel's environment variables. The first commit is `.gitignore`, before any key exists locally.

The single list of variables, with "where to get it" for each, is [`.env.example`](../.env.example). Every secret is optional: without a Gemini key the app shows "Quick plan (no AI)"; without a data.gov.in key it shows the Open-Meteo estimate, labelled.

## Accounts and keys

| What | Where | Secret? |
|---|---|---|
| Gemini API key | [Google AI Studio → API keys](https://aistudio.google.com/apikey). At K-1, record the pinned model's free-tier requests per day; if short, enable billing on that project with a budget alert and a daily quota (taste d3) | yes |
| data.gov.in API key (CPCB feed) | [data.gov.in](https://data.gov.in) → My Account → Generate API Key; "Request API" on the resource page if it says the API doesn't exist | yes |
| Supabase project URL + anon key | [Supabase](https://supabase.com/dashboard) → Project Settings → API | no (RLS protects data) |
| Vercel account | [vercel.com](https://vercel.com) (Git import, Hobby) | account |
| GitHub repo (public) | [github.com/new](https://github.com/new); confirm secret-scanning push protection is on | account |
| Open-Meteo | no key needed | — |
| Supabase secret / service-role key | **not used by design**; don't add it anywhere | — |

## Gemini quota (recorded at K-1, 29 Nov 2026)

Pinned model: **`gemini-3.5-flash-lite`** (stable, GA 21 Jul 2026, no shutdown date; structured output; thinking `MINIMAL`, the lowest level). It replaced `gemini-3.8-flash` on 29 Nov 2026, after AG-8's live runs and the eval got nothing but 503 "high demand" on the free tier, a provider-side overload developers reported for days ([forum](https://discuss.ai.google.dev/t/gemini-3-8-flash-api-returns-503-but-ai-studio-works/187076)). A live probe the same day: `gemini-3.6-flash` also 503; `gemini-3.5-flash-lite` answered (1.3 s typical, one 6.9 s spike). `gemini-3.7-flash` and `gemini-3.5-flash` are no way out: they route to 3.8 and 3.6. Upgrade to `gemini-3.6-flash` (stable, fuller Flash) once it stops returning 503; switching is one line in `.env.local` / Vercel (`GEMINI_MODEL`), and `runGemini` picks the thinking level per model (3.8 rejects `MINIMAL`, so it gets `LOW`). Free tier: about **5 requests/minute and 20 requests/day** per project (Google doesn't publish free numbers; check AI Studio → Rate limits for this key's project). `GEMINI_DAILY_CAP` = 15 leaves headroom. 20/day does **not** cover AG-8's 10 live runs plus `eval:ai` plus testing and judging in one day, so either spread them across days (and space live runs ≥ 12 s apart for the 5/minute limit) or enable billing on the AI Studio project with a budget alert (taste d3) and raise the cap.

## On Vercel

Project → Settings → Environment Variables → add each name from `.env.example` for **Production and Preview**, then redeploy (env changes need a redeploy). T-1 uses a Preview variable scoped to the `t1-bad-key` branch only.

## Checklist before each submission

- [ ] `/api/health` on production → `ok: true`, `cpcbAgeMin` not null (or the Open-Meteo fallback is clearly labelled).
- [ ] Gemini quota left (AI Studio → usage); `GEMINI_DAILY_CAP=0` is the kill switch.
- [ ] Supabase: anonymous sign-ins on, their rate limit raised, Site URL set.
- [ ] No key in the repo: `git log -p | grep -iE "AIza|api-key=|sb_secret|service_role"; test $? -eq 1`.
