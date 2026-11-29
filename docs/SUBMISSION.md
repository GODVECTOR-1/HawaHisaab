# SUBMISSION: checklist, demo script, LinkedIn template

Requirements from the explainer session (see [../CHALLENGE_6_BRIEF.md](../CHALLENGE_6_BRIEF.md)):
1. Deployed app link · 2. GitHub repo link · 3. LinkedIn post (mandatory) · 4. Demo video (screen recording).
**3 attempts; only the LAST counts, not the best.** Attempt 1 is insurance (S-0); attempts 2–3 only when this checklist passes and the change should raise the score (PLAN.md A3).

## Pre-submit checklist

- [ ] Production URL opens in incognito **on a phone and on a laptop**; "Use my location" (or city search) + "Use an example family" reaches Today with live data in under a minute
- [ ] `/api/health` → `ok: true`, `cpcbAgeMin` not null (or the fallback is clearly labelled)
- [ ] T-1 passed: with an invalid Gemini key on the `t1-bad-key` preview, the plan renders as "Quick plan (no AI)", Retry is hidden, Ask shows the unavailable state
- [ ] CI green: lint, typecheck, unit, route, E2E (320 px and 768 px), axe; `npm run check:rls` passes
- [ ] Lighthouse mobile on Today: Perf ≥ 85, A11y ≥ 95, Best Practices ≥ 95
- [ ] README has the sample input (the example family), architecture, prompt flow, assumptions, AI-vs-human table, attribution
- [ ] No secrets in the repo (see ENV_KEYS.md)
- [ ] Repo is public; `main` equals the submitted state, tagged `submitted-N`
- [ ] Every brief keyword is visibly covered: **low-emission daily routines** (Family plan + What-If), **indoor air quality** (Room Coach + Today's indoor card), **sustainable alternatives** (commute switch + CO₂), **location** (live location, nearest CPCB station, all India), **lifestyle** (members' routines), **direct impact of choices** (ImpactChips everywhere)

## Lighthouse (mobile, 30 Nov 2026)

`npm run lighthouse` ([scripts/lighthouse.ts](../scripts/lighthouse.ts)): Lighthouse 13 with its mobile defaults (Moto G Power emulation, simulated slow 4G, 4× CPU slowdown) on a production build with `E2E_STUBS=1`, after onboarding the example family in the same browser profile.

| Page | Performance | Accessibility | Best Practices | SEO | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` | 99 | 100 | 96 | 100 | 0.8 s | 100 ms | 0 |
| `/onboarding` | 100 | 100 | 96 | 100 | 0.9 s | 70 ms | 0 |
| `/today` | 72 | 100 | 96 | 100 | 4.5 s | 420 ms | 0.084 |

What moved the numbers:

- **WebGL backgrounds** (Welcome wash, onboarding aurora, the app sky) draw their first frame at once and start moving only after the page has settled ([lib/ambient.ts](../lib/ambient.ts)). Where WebGL runs without a GPU (software rendering: Lighthouse's headless Chrome, VMs, blocklisted GPUs) they draw one still frame, as under reduced motion. Before: about 155 s of blocking time on every page.
- **The app sky** loads in its own chunk (`next/dynamic`), outside the page's first render.
- **Layout:** the AQI hero and its loading placeholder share one height, and the moves and rings keep a placeholder per member while the plan is written (CLS 0.594 → 0.084).
- **Today's hero** paints from the last air response on the device while it refreshes, with that response's own "Updated" time.
- **Vercel Analytics** loads only on Vercel (its script 404s anywhere else and cost Best Practices points).

**Not met: `/today` Performance 72 (target 90).** The LCP element is the AQI number, and it can only render after the browser has signed in, read the household under RLS and fetched `/api/air`: three round trips on slow 4G after the JavaScript hydrates. Reaching 90 would mean server-rendering Today with the person's household, which [TRD.md §2](TRD.md) rules out (Server Components never read the Supabase session). Best Practices stays at 96 because Chrome logs a DevTools "issue" for the CSP's `'unsafe-inline'` (a nonce-based CSP is deferred: it would make every page dynamic).

## Demo video script (≤ 3 min)

| Time | Show | Say (short) |
|---|---|---|
| 0:00–0:30 | Today with two family members side by side: different moves for Aarav and Dadi | "Same air, same family, different advice: Aarav plays at 2 pm, Dadi walks after lunch." |
| 0:30–0:50 | Welcome → "Use my location" → "Use an example family" → save | Live location, live CPCB station + distance + time, live weather. "No demo mode; this is my real air right now." |
| 0:50–1:15 | Family plan | Gemini plan per member; why + impact chips. "Gemini writes the words; every number comes from our model." |
| 1:15–1:45 | Riya's Budget → What-If: auto → metro, N95 on | Delta animates, the sky clears a notch, CO₂ effect. "That's the *direct impact of a choice*." |
| 1:45–2:05 | Home | Bedroom purifier "safe in ~20 min", "don't ventilate now; best at 2 pm". |
| 2:05–2:25 | Ask (Hindi) | "क्या आरव शाम 5 बजे खेल सकता है?" → tool use → answer with source. |
| 2:25–2:45 | Settings → How we estimate; the "Quick plan (no AI)" fallback | Honest sources; works even without AI. |
| 2:45–3:00 | Architecture slide; resize to a phone | v0 + Antigravity + Supabase + Gemini on Vercel; tests, accessibility, works on any device. |

Record at 1080p, mostly in a phone viewport (DevTools 390 × 844), cursor visible. **Make sure no keys are on screen.** Upload as a new version of the attempt-1 Drive file so the submitted link stays valid.

## LinkedIn post template

> 🌫️ **What is today's air costing your family?** For #PromptWars Virtual Challenge 6 (Urban Air Quality Assistant) by @Google for Developers × @Hack2skill, I built **HawaHisaab**: a GenAI assistant that turns live CPCB data, your live location and today's weather into a *breath budget* for every family member.
>
> **The idea:** most air apps show a number. HawaHisaab shows what each choice *changes*: switch auto → metro and Riya's day drops from 6.1 to 4.2 "cigarettes"; move Aarav's play to 2–4 pm; run the bedroom purifier from 9:35 pm.
>
> **🛠️ Tools & why**
> • **v0.dev**: fast, accessible UI with animated gradients, on phones and desktops
> • **Google Antigravity**: built the route handlers, maths engine and tests
> • **Gemini API**: personalised plans (structured output) + chat with function calling
> • **Supabase**: Postgres + anonymous auth with row-level security
> • **Vercel**: one Next.js app with functions in Mumbai · **CPCB (data.gov.in)** + **Open-Meteo** for real data
> • **Claude Code**: research, PRD/TRD, plan review
>
> **🏗️ Architecture:** one Next.js app on Vercel → CPCB/Open-Meteo + Gemini, with Supabase for data; a shared TypeScript maths library runs in both the browser (instant what-ifs) and the server.
>
> **🧠 How my prompts evolved:** v1 "give tips" → generic advice with made-up numbers. v2 added a JSON schema → structured but still guessing. v3: the app pre-computes every action's impact and Gemini may only pick and explain from that list, with a validator, retry and a rules fallback. *(Add your real eval numbers.)*
>
> **🤝 GenAI vs me:** GenAI chose and phrased the advice and scaffolded code/UI; I designed the exposure and indoor models, picked the sources and constants, built the guardrails and set the accessibility rules.
>
> 🔗 App: … · Code: … · Demo: …
> #PromptWars #BuildWithAI #GoogleForDevelopers #Gemini #Antigravity #AirQuality #Delhi

(Add 2–3 screenshots: the Today screen with two members side by side, a What-If delta, a v1-vs-v3 prompt comparison.) Publish a rough version at attempt 1 and edit that same post in place later (S-2), so the submitted URL stays valid.

## Optional extra

The most-engaging Instagram reel earns 5,000 Prompt Credits. It's not required; a 30 s cut of the What-If "sky clears" moment works well.
