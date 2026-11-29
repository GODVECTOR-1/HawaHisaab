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

Pinned model: `gemini-3.8-flash` (stable, GA 2 Sep 2026, no shutdown date). Free tier: about **5 requests/minute and 20 requests/day** per project (Google doesn't publish free numbers; check AI Studio → Rate limits for this key's project). `GEMINI_DAILY_CAP` = 15 leaves headroom. 20/day does **not** cover AG-8's 10 live runs plus `eval:ai` plus testing and judging in one day, so either spread them across days (and space live runs ≥ 12 s apart for the 5/minute limit) or enable billing on the AI Studio project with a budget alert (taste d3) and raise the cap.

## On Vercel

Project → Settings → Environment Variables → add each name from `.env.example` for **Production and Preview**, then redeploy (env changes need a redeploy). T-1 uses a Preview variable scoped to the `t1-bad-key` branch only.

## Checklist before each submission

- [ ] `/api/health` on production → `ok: true`, `cpcbAgeMin` not null (or the Open-Meteo fallback is clearly labelled).
- [ ] Gemini quota left (AI Studio → usage); `GEMINI_DAILY_CAP=0` is the kill switch.
- [ ] Supabase: anonymous sign-ins on, their rate limit raised, Site URL set.
- [ ] No key in the repo: `git log -p | grep -iE "AIza|api-key=|sb_secret|service_role"; test $? -eq 1`.
