# HawaHisaab (हवा हिसाब)

**Your family's air, accounted for.** A GenAI assistant that turns live CPCB air data, your location and today's weather into a personal *breath budget* for every family member — different ages, different routines, different advice.

🔗 **Live:** [hawa-hisaab.vercel.app](https://hawa-hisaab.vercel.app)

<!-- Replace with an actual screenshot: two family members side-by-side getting different advice -->
> **Screenshot:** Aarav (7, plays outdoors) is told to shift playtime to 2–4 pm; Dadi (68, asthma) is told to skip the morning walk entirely. Same air, same family, different advice.

Built for **PromptWars Virtual — Challenge 6: Urban Air Quality Assistant** ([Google for Developers × Hack2skill](CHALLENGE_6_BRIEF.md)).

---

## The problem

Air apps show a number. They don't tell a 7-year-old when to play or a grandmother with asthma when to walk. Indian families in Delhi, Mumbai, Kolkata and other polluted cities need **personalised, actionable advice** — not another AQI widget.

HawaHisaab helps **families with children, elderly members, commuters and students** navigate severe winter smog by suggesting low-emission daily routines, indoor air quality hacks and sustainable alternatives — tailored to each member's age, health and lifestyle, with the direct impact of every choice shown as a number.

### Challenge requirements → Features

| Requirement (from brief) | HawaHisaab feature |
|---|---|
| Low-emission daily routines | Family Plan: per-member morning/afternoon/evening actions with impact chips |
| Indoor air quality hacks | Room Coach: per-room purifier timing, ventilation window, indoor PM2.5 |
| Sustainable alternatives | What-If Budget: switch auto → metro, see the cigarette-equivalent and CO₂ drop |
| Location + lifestyle personalisation | Live GPS/city search (all India) + household profiles (age, conditions, routines) |
| Direct impact of choices | ImpactChips everywhere: Δ cigarettes, Δ PM2.5 µg/m³, Δ CO₂ g |
| Real, live data with source + timestamp | CPCB station badge with distance + observed time; Open-Meteo labelled fallback |
| Works for non-technical users | One-tap onboarding, example family, EN/हिं, dark mode, mobile-first |

---

## How it scores

### Code Quality

- **TypeScript strict** with `noUncheckedIndexedAccess` — `npm run typecheck` passes with 0 errors
- **ESLint** with `eslint-config-next`, `typescript-eslint/strict`, `jsx-a11y/recommended` — [`eslint.config.mjs`](eslint.config.mjs)
- Zod schemas shared between client and server — [`lib/core/schemas.ts`](lib/core/schemas.ts)
- CI runs lint, typecheck, test, build, audit and a key-grep on every push — [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

### Security

- **Row-Level Security** on every Supabase table with `force row level security` — [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)
- **No service-role key anywhere** — the server reads data through the user's cookie session, so RLS applies server-side too
- `npm run check:rls` signs in two anonymous users and proves cross-user access is blocked — [`scripts/rls-check.ts`](scripts/rls-check.ts)
- Per-IP rate limits, 32 KB body cap, RFC 9457 errors (never stack traces), CSP headers — [`lib/server/route.ts`](lib/server/route.ts), [`next.config.ts`](next.config.ts)
- `npm audit --omit=dev --audit-level=high` clean; CI greps for leaked API keys
- Full write-up: [**SECURITY.md**](SECURITY.md)

### Efficiency

- **Vercel functions in Mumbai (`bom1`)** — [`vercel.json`](vercel.json) — sub-200 ms TTFB for Indian users
- Shared plan cache (6 h, keyed on input hash + model + prompt version); CPCB station index cached 15 min; weather 15 min; air quality 30 min
- `lib/core` runs in both browser (instant What-If) and server (plan generation) — no duplicate logic
- Gemini: 7 s budget per call, one retry if time remains, then rules fallback — never blocks the page

### Testing

- **260 unit/component tests** across 23 test files — `npm test` ([`vitest.config.mts`](vitest.config.mts))
- Component tests with Testing Library: BreathRing, ImpactChip, HourStrip, PlanStatusChip, What-If, Delete-data flow, Share fallback — [`test/components/`](test/components/)
- Server route tests for every API endpoint — [`test/server/`](test/server/)
- Core maths: AQI, dose, emissions, indoor model, forecast, actions — [`test/core/`](test/core/)
- **Playwright E2E** at 320 px and 768 px: Welcome → onboarding → Today → Family → Budget → Home → Ask → Settings → Delete — [`e2e/walk.spec.ts`](e2e/walk.spec.ts)
- **axe-core** accessibility audit on every page (0 serious/critical violations) — `@axe-core/playwright`

### Accessibility

- `eslint-plugin-jsx-a11y` recommended ruleset enforced — [`eslint.config.mjs`](eslint.config.mjs)
- `prefers-reduced-motion` honoured (WebGL shaders and Motion animations)
- `aria-live` regions for What-If result announcements
- English and Hindi (`messages/en.json`, `messages/hi.json`)
- Mobile-first responsive design (tested at 320 px, 768 px, desktop)
- Dark mode support

### Problem Alignment

- Every brief keyword is visibly covered:
  - **Low-emission daily routines** → Family Plan + What-If Budget
  - **Indoor air quality** → Room Coach + Today's indoor card
  - **Sustainable alternatives** → commute switch + CO₂ impact
  - **Location** → live GPS, nearest CPCB station (all India)
  - **Lifestyle** → member profiles (age, conditions, routines)
  - **Direct impact of choices** → ImpactChips on every action
- Works **without Gemini**: if the API key is exhausted at judging time, a rules-based "Quick plan (no AI)" still renders — [`lib/server/plan-rules.ts`](lib/server/plan-rules.ts)
- "Not a chatbot": the app pre-computes every impact; Gemini only picks and explains

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Browser (Next.js 16 on Vercel, bom1 Mumbai)                │
│  ┌──────────┐  ┌──────────┐  ┌───────────┐  ┌───────────┐  │
│  │  Today    │  │  Family  │  │  Home     │  │  Ask      │  │
│  │  Budget   │  │  Plan    │  │  Room     │  │  Chat     │  │
│  │  What-If  │  │          │  │  Coach    │  │  (tools)  │  │
│  └────┬─────┘  └────┬─────┘  └────┬──────┘  └────┬──────┘  │
│       │  lib/core (shared maths: dose, indoor, emissions)   │
│       └──────────────┼────────────┼───────────────┘         │
└──────────────────────┼────────────┼─────────────────────────┘
                       │            │
            ┌──────────▼────────────▼──────────┐
            │  Next.js Route Handlers (API)     │
            │  withRoute: auth · rate · zod     │
            └──┬──────────┬──────────┬─────────┘
               │          │          │
   ┌───────────▼┐  ┌──────▼──────┐  ┌▼────────────┐
   │  Supabase   │  │  CPCB       │  │  Gemini API  │
   │  Postgres   │  │  data.gov.in│  │  structured  │
   │  + RLS      │  │  + Open-    │  │  output +    │
   │  anon auth  │  │  Meteo      │  │  fn calling  │
   └─────────────┘  └─────────────┘  └──────────────┘
```

### AI prompt flow

```
Household + Air + lib/core
        │
        ▼
  Build input JSON (candidate actions with precomputed impacts)
        │
        ▼
  Gemini (responseSchema + action-id enum constraint)
        │
        ▼
  Zod parse → action-id allowlist → number-free text check
        │
     ┌──┴──┐
     │ OK  │ Fail (and ≥ 3 s remain)
     │     ▼
     │  Retry with validation errors
     │     │
     │  ┌──┴──┐
     │  │ OK  │ Fail
     ▼  ▼     ▼
   Gemini   Rules fallback
   plan     "Quick plan (no AI)"
        │
        ▼
  Map positional keys → database IDs, attach lib/core impacts
        │
        ▼
  Cache (plans table + shared unstable_cache, 6 h)
```

**Key principle:** `lib/core` computes every number (AQI, dose, cigarette-equivalents, indoor PM2.5, CO₂). Gemini only picks *which* precomputed actions matter for *whom* and writes the *why*. See [`docs/AI.md`](docs/AI.md) and [`docs/SCIENCE.md`](docs/SCIENCE.md).

---

## Who builds what (GenAI vs human)

| GenAI (Gemini in the app) | GenAI (build tools) | Human-designed |
|---|---|---|
| Choosing & ordering actions per member, writing "why", Hindi/English phrasing, chat answers via tools | v0: UI screens & components · Antigravity: route handlers, server code & tests · Claude Code: research, specs, plan review | Product angle (Breath Budget), exposure + indoor models, constants & sources, guardrail pipeline, data-source strategy, design system, accessibility rules, final review |

---

## Quickstart

**Needs:** Node 24, a free [Supabase](https://supabase.com) project. Gemini and data.gov.in keys are **optional**.

```bash
git clone https://github.com/GODVECTOR-1/HawaHisaab.git hawahisaab && cd hawahisaab
npm install
cp .env.example .env.local
# Fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see below)
# GEMINI_API_KEY and DATA_GOV_IN_API_KEY are optional
npm run dev
# Open http://localhost:3000
```

**Supabase setup (one time):**
1. Create a project (region: **Mumbai**)
2. SQL Editor → paste and run [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql)
3. Authentication → Providers → enable **Anonymous sign-ins**
4. Copy Project URL → `NEXT_PUBLIC_SUPABASE_URL`; anon public key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Details: [`docs/DATABASE.md`](docs/DATABASE.md) · All env vars: [`.env.example`](.env.example) · [`docs/ENV_KEYS.md`](docs/ENV_KEYS.md)

**Done when:** Welcome → **Get started** → **Use my location** → **Use an example family** → **Use a default home** → **Finish** → Today loads with the example family and live air data.

---

## Sample input (for evaluators)

Open the app → **Get started** → **Use my location** (or search your city) → **Use an example family** → save. The example family is:

| Member | Age | Notes |
|---|---|---|
| Riya | Adult | Auto commute |
| Aarav | 7 | Plays outside at 5 pm |
| Dadi | 68 | Asthma, morning walk |
| Kabir | 16 | Cricket |

It only fills the form — you can edit anything. Everything after is live: your nearest CPCB station, the Open-Meteo forecast, and Gemini's plan (or the "Quick plan (no AI)" fallback).

---

## Manual test (10 minutes, on the live site, incognito)

1. **Phone and laptop:** Welcome → Get started → Use my location (allow) → Use an example family → Use a default home → Finish.
2. **Today:** air number and source badge, four members, indoor card, forecast. Switch EN/हिं and dark mode.
3. **Family:** tap a member → **Budget:** switch commute to metro → number drops → Apply to my routine → reload, still metro.
4. **Home:** each room has its own tip. **Ask:** one question about today's air.
5. **Settings** → Delete my data → back on Welcome with "Your data was deleted."

---

## Assumptions & limits

- **Indoor PM2.5 is estimated** from outdoor conditions, room type, window habits and purifier state — there is no live indoor sensor. See the model in [`docs/SCIENCE.md`](docs/SCIENCE.md).
- **Cigarette-equivalent** is a communication device (Berkeley Earth formula: 1 cigarette ≈ 22 µg/m³ × 24 h exposure), not a clinical measure.
- Dose and exposure calculations are **estimates for comparison**, not medical readings.
- Location is rounded to 0.01° (~1 km) before storage. No real names or birthdates are stored.
- CPCB station coverage varies; rural areas may fall back to the Open-Meteo model estimate.

## Data sources & licences

| Source | What | Licence / Terms |
|---|---|---|
| [CPCB via data.gov.in](https://data.gov.in) | Real-time AQI, PM2.5, PM10 and other pollutants from monitoring stations | Government of India Open Data (GODL) |
| [Open-Meteo](https://open-meteo.com) | Hourly air quality forecast (CAMS), weather, geocoding | CC BY 4.0 (non-commercial free tier) |
| [Gemini API](https://ai.google.dev) | Structured plan generation, function-calling chat | Google AI Terms of Service |
| [Supabase](https://supabase.com) | Postgres database, anonymous auth, RLS | Apache 2.0 (platform ToS for hosted) |

## ⚠️ Not medical advice

HawaHisaab is an educational tool. Its estimates help you compare choices — they are not clinical measurements or diagnoses. For symptoms or health concerns, consult a doctor.

---

## Docs

| Doc | What it answers |
|---|---|
| [docs/SCIENCE.md](docs/SCIENCE.md) | AQI formula, dose maths, indoor model, every constant and its source |
| [docs/AI.md](docs/AI.md) | Gemini prompts, schemas, guardrails, fallback, prompt-evolution log |
| [docs/API.md](docs/API.md) | Route handler contracts and error codes |
| [docs/DATABASE.md](docs/DATABASE.md) | Supabase tables, RLS, `create_household` |
| [docs/DESIGN.md](docs/DESIGN.md) | Design system, gradients, motion, accessibility |
| [docs/ENV_KEYS.md](docs/ENV_KEYS.md) | Every environment variable |
| [SECURITY.md](SECURITY.md) | What is protected and how |

---

## Licence

MIT — see [LICENSE](LICENSE).
