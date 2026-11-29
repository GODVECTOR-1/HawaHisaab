# HawaHisaab (हवा हिसाब)

> **"Your family's air, accounted for."**
> A GenAI assistant that turns live CPCB air data, your live location and today's weather into a personal *breath budget* for every family member. It plans each person's day around the cleanest hours, coaches every room in the home, and shows how much each choice changes the budget.

Built for **PromptWars Virtual, Challenge 6: Urban Air Quality Assistant** (see [CHALLENGE_6_BRIEF.md](CHALLENGE_6_BRIEF.md)). Status: in development; the build order is [docs/PLAN.md](docs/PLAN.md). The live link, screenshots and full architecture land here at attempt 1 (S-0) and in AG-16.

## Sample input (for evaluators)

Open the app on any device → **Get started** → **Use my location** (or search your city) → **Use an example family** → save. The example family is Riya (adult, auto commute), Aarav (7, plays outside at 5 pm), Dadi (68, asthma, morning walk) and Kabir (16, cricket); it only fills the form, so you can edit anything. Everything after that is live: your nearest CPCB station, the Open-Meteo forecast and weather, and Gemini's plan (or the "Quick plan (no AI)" fallback).

## Who builds what

| Layer | Tool | Lives in |
|---|---|---|
| Frontend UI (screens, animation, gradients) | **v0.dev** | `app/` pages, `components/` |
| Route handlers, server code, shared maths, wiring | **Antigravity** | `app/api/*`, `lib/server/*`, `lib/core/*` |
| Database + auth | **Supabase** | `supabase/migrations` |
| GenAI | **Gemini API** | called only from `lib/server/gemini.ts` |
| Hosting | **Vercel** (functions in Mumbai, `bom1`) | `vercel.json` |
| Specs, review, plan supervision | **Claude Code** (+ `/autoplan`, ponytail) | `docs/` |

## Quickstart (local)

Needs Node 24 and a free Supabase project. The Gemini and data.gov.in keys are **optional**.

```bash
git clone <this repo> hawahisaab && cd hawahisaab
npm install
cp .env.example .env.local   # fill the two NEXT_PUBLIC_SUPABASE_* values; the rest is optional
npm run dev               # http://localhost:3000
```

Supabase checklist: create a project (region Mumbai) → SQL Editor → paste and run `supabase/migrations/0001_init.sql` → Authentication → enable **Anonymous sign-ins**. Details: [docs/DATABASE.md](docs/DATABASE.md).

## Runbook

- **AI kill switch:** set `GEMINI_DAILY_CAP=0` on Vercel and redeploy; plans fall back to "Quick plan (no AI)".
- **Bad deploy:** Vercel → Deployments → Instant Rollback.
- **Health:** `GET /api/health` → `{ ok, version, cpcbAgeMin, aiAvailable, aiReason }`; a daily Vercel Cron calls it to keep Supabase awake.

## Docs, in reading order

| # | Doc | What it answers |
|---|---|---|
| 1 | [docs/RESEARCH.md](docs/RESEARCH.md) | What rivals already built, where the gaps are, why our angle is unique |
| 2 | [docs/PRD.md](docs/PRD.md) | Who it's for, what it does, priorities, acceptance criteria |
| 3 | [docs/TRD.md](docs/TRD.md) | Architecture, stack decisions, security, performance, testing, deploy |
| 4 | [docs/SCIENCE.md](docs/SCIENCE.md) | AQI formula, dose and cigarette maths, indoor model, every constant and its source |
| 5 | [docs/API.md](docs/API.md) | Route handler contract and error codes |
| 6 | [docs/DATABASE.md](docs/DATABASE.md) | Supabase tables, RLS, `create_household` |
| 7 | [docs/AI.md](docs/AI.md) | Gemini prompts, schemas, guardrails, fallback reasons, prompt-evolution log |
| 8 | [docs/DESIGN.md](docs/DESIGN.md) | Design system, gradients, motion, screens, accessibility, devices |
| 9 | [docs/ENV_KEYS.md](docs/ENV_KEYS.md) + [.env.example](.env.example) | Every key: where to get it and where it goes |
| 10 | [docs/PLAN.md](docs/PLAN.md) | Ordered build plan with owners and "done when" checks |
| 11 | [docs/prompts/V0_PROMPTS.md](docs/prompts/V0_PROMPTS.md) | Copy-paste prompts for v0 |
| 12 | [docs/prompts/ANTIGRAVITY_PROMPTS.md](docs/prompts/ANTIGRAVITY_PROMPTS.md) | Copy-paste prompts for Antigravity, one per task |
| 13 | [docs/SUBMISSION.md](docs/SUBMISSION.md) | Submission checklist, demo-video script, LinkedIn post template |

## Ground rules

1. **Numbers come from code, words come from Gemini.** Gemini never invents AQI, doses or impacts.
2. **Live, real data only.** The person's own location; CPCB first, Open-Meteo for forecast, weather and fallback. Source and timestamp are always visible. No demo mode.
3. **Works without Gemini.** If the key is exhausted or expired at judging time, a rules-based plan still renders, labelled "Quick plan (no AI)".
4. **No secret ever reaches the browser.** No Supabase secret/service-role key is used at all.
5. **Accessible and device friendly by default.** WCAG 2.2 AA, `prefers-reduced-motion` honoured, English and Hindi, phones to desktops.

Licence: MIT (the `LICENSE` file is added in AG-16).
