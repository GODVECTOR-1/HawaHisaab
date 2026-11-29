# TRD: HawaHisaab technical requirements (plan v10)

Related: [PRD.md](PRD.md) · [API.md](API.md) · [DATABASE.md](DATABASE.md) · [AI.md](AI.md) · [SCIENCE.md](SCIENCE.md) · [PLAN.md](PLAN.md) · [`.env.example`](../.env.example)

## 1. Decisions (and why)

| Decision | Choice | Why |
|---|---|---|
| Language | **TypeScript everywhere** (strict) | One language for UI, server and maths; shared zod schemas mean the UI and server can't drift; one lint/test toolchain |
| Repo | **One Next.js app**, npm, Node 24 (`"engines": {"node": "24.x"}`, exact `next` version) | v0 builds `app/` pages and `components/`; Antigravity builds `app/api/*`, `lib/server/*` and `lib/core/*`. No second deployable |
| Frontend | Next.js App Router from v0, Tailwind v4, shadcn/ui, `motion`, lucide-react, `@supabase/ssr` | v0's native output |
| Server | **Next.js route handlers** (Node runtime) behind one wrapper, `withRoute` | Secrets stay on the server without a separate API, cross-origin setup or token checks |
| Maths | **`lib/core`**: pure functions, zero I/O, only `zod` | Runs in the browser (instant What-If, indoor card) and on the server (plans, chat tools); unit-tested to ≥ 95% lines |
| Database / auth | **Supabase Postgres + Auth (anonymous sign-in)**, cookie session | No signup; Row-Level Security does the authorisation |
| GenAI | **Gemini API** via `@google/genai`, a pinned stable model id in `GEMINI_MODEL` | Structured JSON output + function calling |
| Air and weather data | **CPCB (data.gov.in)** for AQI; **Open-Meteo** for the hourly forecast, current weather, geocoding and fallback | Real data; Open-Meteo needs no key |
| Hosting | **Vercel** Hobby, functions pinned to **`bom1` (Mumbai)**; Production from `main`, Preview from `dev` | Next to Supabase Mumbai and data.gov.in; one deploy |
| Caching | Vercel's regional cache behind `fetch` (`cache: 'force-cache'` + `next.revalidate`) and `unstable_cache`; `cacheComponents` off | Shared by all instances in the region; 2 MB per item |
| i18n | Two JSON dictionaries (`en`, `hi`) + one `t()` helper in `lib/i18n.ts` | Two languages don't need a framework; Gemini answers in the chosen language |
| Not used | No service-role/secret Supabase key, no Redis, no queue, no ORM, no state library, no `proxy.ts` | Fewer moving parts, smaller attack surface |

## 2. Architecture

```
 Browser: v0 pages (client components) + lib/core (What-If, indoor card)
   │ navigator.geolocation (only on tap; rounded to 0.01°) · city search
   │ supabase-js browser client: anonymous session in cookies, refreshes itself
   │   rpc create_household(), edits, delete ────────────────────────────────┐
   │ fetch /api/* (same origin, cookies)                                      │
   ▼                                                                          │
 Vercel functions, region bom1 (Next.js route handlers, Node)                 │
   app/api/{air, places, plan, room-coach, ask, health}                       │
     │ every route → withRoute({ auth, limit })  lib/server/route.ts          │
     │   ├ zod input · 32 KB byte cap · problem+json · requestId              │
     │   ├ per-IP limit map (bounded, per instance; IPv6 /64)                 │
     │   └ server Supabase client from request.cookies → auth.getUser()       │
     ├ lib/server/cpcb.ts ── unstable_cache(station index, 900 s) ──► data.gov.in
     │     cold: race 3 s → Open-Meteo; after() finishes the build             │
     ├ lib/server/openmeteo.ts ── fetch force-cache ──► Open-Meteo            │
     │     (air quality 1800 s, weather 900 s, geocoding 86400 s)             │
     ├ lib/server/gemini.ts ── runGemini(): 120/h/IP gate, daily cap, 12 s    │
     │     budget, fallbackReason, aiAvailable; shared plan cache (6 h) ──► Gemini API
     ├ lib/server/supabase.ts ── RLS (owner_id = auth.uid()) ──► Supabase Postgres (Mumbai) ◄┘
     └ lib/core/* (pure: aqi, dose, indoor, forecast, actions, emissions, time, schemas)
 Vercel Cron (daily, production) ──► /api/health ──► one Supabase query (keep-alive)
```

Every `lib/server` file starts with `import 'server-only'`, so a client import fails the build. Server Components never read the Supabase session; it is read only in route handlers and by the browser client.

### Request flow: "Today" screen
1. The browser reads the household from Supabase (RLS).
2. In parallel: `GET /api/air?lat&lon` (nearest CPCB station, adjusted 48 h outlook, clean windows, current weather) and `POST /api/plan`. The hero renders before the plan.
3. The browser runs `lib/core` per member → Breath Budget rings and the indoor card (no round trip).
4. The plan renders with the computed impact chips, or the rules plan with its chip.
5. Air and weather refresh when the tab regains focus and every 15 min while open.

## 3. Repository layout

```
/
├─ app/
│  ├─ page.tsx                     # Welcome
│  ├─ onboarding/…                 # Location → Family → Home
│  ├─ (app)/today|family|budget/[memberId]|home|ask|settings
│  ├─ api/air|places|plan|room-coach|ask|health/route.ts
│  └─ manifest.ts                  # installable web app
├─ components/hh/                  # SkyGradient, AqiHero, BreathRing, HourStrip, PlanStatusChip…
├─ lib/
│  ├─ core/                        # aqi dose indoor forecast actions emissions time constants schemas
│  ├─ server/                      # route cpcb openmeteo gemini supabase (all 'server-only')
│  ├─ supabase/                    # browser client + generated database.types.ts
│  ├─ i18n.ts, example-family.ts, types.ts (v0; replaced by lib/core/schemas types)
├─ messages/en.json, hi.json
├─ scripts/eval-ai.ts, rls-check.ts
├─ test/ (+ fixtures/*.json: response bodies only, recorded from live calls)
├─ e2e/                            # Playwright + axe
├─ supabase/migrations/0001_init.sql
├─ docs/
├─ vercel.json                     # "regions": ["bom1"], daily cron → /api/health
└─ .github/workflows/ci.yml
```

## 4. Data sources

### Live location
`navigator.geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 })`, called only when the person taps "Use my location" (HTTPS, which Vercel provides). The device rounds to 0.01° before sending or saving. Outside India (lat 6–38, lon 68–98) → "India only". Denied or timed out → city search (`/api/places`, Open-Meteo geocoding, `countryCode=IN`).

### CPCB via data.gov.in
- `GET https://api.data.gov.in/resource/<CPCB_RESOURCE_ID>?api-key=…&format=json&limit=1000&offset=N`, paged until all records are in (~500 stations × ~7 pollutants). The URL (which carries the key) is built in one function and logged by resource id only.
- The **station index** is one `unstable_cache(buildStationIndex, ['cpcb-index', SCHEMA_V], { revalidate: 900 })` entry: pages fetched with `cache: 'no-store'`, validated (≥ 100 records, parseable `last_update`), and a bad, empty or error response throws, so the last good index stays. The compact index stays far under the 2 MB item limit.
- `last_update` is IST without an offset (format confirmed by C-1) and is parsed with `+05:30`.
- **C-1 result (29 Nov 2026, `scripts/cpcb-probe.ts`, body in `test/fixtures/cpcb-sample.json`):** 3,920 records from 560 stations in 4 pages of ~430 KB each. Record fields are `country, state, city, station, last_update, latitude, longitude, pollutant_id, min_value, max_value, avg_value`: all strings, `"NA"` when missing (265 records). The metadata declares the last three as `pollutant_min/max/avg`, but records use `*_value`. `pollutant_id` is one of `PM2.5, PM10, NO2, SO2, CO, OZONE, NH3`. `last_update` is `DD-MM-YYYY HH:mm:ss` IST, with one hourly timestamp for every record. `min ≤ avg ≤ max` held for all 3,655 numeric records, with avg at 0.43 of the range on average: a window (24 h) average, so Today keeps the "24-hour AQI · CPCB" label. **The values are per-pollutant NAQI sub-indices (0–500), not concentrations** (found in AG-7): every value is an integer ≤ 500, CO reads 1–160 (impossible in mg/m³), and read as µg/m³ 262 of 521 stations would have PM2.5 > PM10, against 0 when read as sub-indices. So AQI = max of the published sub-indices (`aqiFromSubIndices`), and PM2.5 in µg/m³ (for `now.pm25` and the forecast anchor) comes from inverting its sub-index (`concentrationFromSubIndex`).
- A request waits at most 3 s for a cold index, then serves Open-Meteo labelled "Model estimate"; the build is never aborted and finishes under `after()`.
- Nearest station: haversine over the index; > 50 km → Open-Meteo. Older than 3 h → `stale: true`.
- ⚠️ The official resource page says the API "does not exist". **Task C-1 tests a live call first.** If it fails, file "Request API" on data.gov.in and run on Open-Meteo, labelled, until it works.

### Open-Meteo
- Air quality: `https://air-quality-api.open-meteo.com/v1/air-quality?latitude&longitude&hourly=pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide,sulphur_dioxide&past_days=1&forecast_days=2&timezone=Asia/Kolkata`, `revalidate: 1800`.
- Weather: `https://api.open-meteo.com/v1/forecast?latitude&longitude&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,weather_code,is_day&timezone=Asia/Kolkata`, `revalidate: 900`. A failure gives `weather: null`, never a failed request.
- Geocoding: `https://geocoding-api.open-meteo.com/v1/search?name&count=10&countryCode=IN`, `revalidate: 86400`.
- Lat/lon rounded to 0.1° in every Open-Meteo URL (neighbours share cache entries; Vercel's outbound IPs share Open-Meteo's per-IP limit). No key; generic `User-Agent: HawaHisaab/1.0`.

## 5. Auth & authorisation

- Saving onboarding calls `supabase.auth.signInAnonymously()`, then `rpc('create_household', { payload })` (one transaction; returns the existing household on a retry).
- 🔒 routes use `withRoute({ auth: 'required' })`: the server Supabase client is built from `request.cookies`, `auth.getUser()` validates the session, and refreshed cookies are written to the response. Missing or invalid → `401 UNAUTHENTICATED`.
- The server reads data **as the person** (their session), so **RLS enforces ownership** server-side too. No service-role or secret key exists anywhere.
- Public routes: `/api/health`, `/api/places`, `/api/air`.

## 6. Security requirements

| Area | Requirement |
|---|---|
| Secrets | Only in Vercel environment variables (Production and Preview) and a git-ignored `.env.local`. `.gitignore` is the first commit. The browser holds only the Supabase URL + anon key. CI greps for `api-key=` and `AIza…` patterns (`grep …; test $? -eq 1`); GitHub push protection on |
| Input | zod on every route; body ≤ 32 KB measured on bytes read; chat message ≤ 1,000 chars, history ≤ 10 turns; `q` 2–64 chars; lat/lon inside India |
| Output | RFC 9457 `application/problem+json` with a code table (API.md), never stack traces or `err.message`; AI text rendered as plain text; no `dangerouslySetInnerHTML` |
| Abuse | Per-IP limits (air 120/h, places 120/h, ask 60/h, health 60/h → 429); Gemini gate 120/h per IP inside `runGemini` (cache hits free; over the gate → rules output with `fallbackReason: 'limit'`); `GEMINI_DAILY_CAP` (0 = AI off). Per function instance, best effort |
| Prompt injection | User free text goes in delimited fields and is never treated as instructions; tools read only the session household; tool outputs come from our code; model output validated with zod + an action-id enum/allowlist (AI.md §4) |
| Database | RLS + `force row level security` on every table; `owner_id default auth.uid()`; restrictive parent-owned policies on insert and update; one household per sign-in; FK cascade for "Delete my data"; `npm run check:rls` with two anonymous sessions |
| Web | Production CSP via `next.config` headers: `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' <SUPABASE_URL>; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` + `X-Content-Type-Options`, `Referrer-Policy` (applies when `NODE_ENV === 'production'`; Vercel Toolbar off on Preview) |
| Privacy | Nicknames only; health flags optional; no chat logs stored; location asked only on tap and rounded to 0.01° on the device |
| Supply chain | Lockfile committed; `npm audit --omit=dev --audit-level=high` in CI |

## 7. Performance & efficiency

- Today: LCP < 2.5 s on 4G; first-route JS < 200 KB gzip (lazy-load charts and chat). Lighthouse mobile Perf ≥ 85; if short, drop particles → backdrop blur → gradient drift.
- What-If recompute < 50 ms (pure functions, memoised per member).
- `/api/air` warm max < 300 ms over 20 runs on the Preview URL. `/api/plan` max < 6 s over 10 example-family runs (Gemini, warm air); worst case with a cold CPCB index about 10.5 s, under `maxDuration = 30`.
- Functions in `bom1`, next to Supabase and data.gov.in.

## 8. Accessibility (WCAG 2.2 AA) and devices

Semantic landmarks · full keyboard support · visible focus · text contrast ≥ 4.5:1 (hero text checked against every sky; other text on the solid sheet) · band shown by text + icon, never colour alone · `aria-live="polite"` for What-If deltas · charts have table fallbacks · `prefers-reduced-motion` disables all non-essential motion · `lang` switches to `hi` · touch targets ≥ 44 px · safe-area insets · layouts from 320 px · form errors announced. Details in DESIGN.md §7.

## 9. Testing (maps to the platform's "Testing" signal)

| Layer | Tool | Must cover |
|---|---|---|
| `lib/core` | Vitest | Every SCIENCE.md fixture; AQI edge cases (missing pollutants, Severe, NA); dose/TWA; indoor time-to-target incl. unreachable; window finder incl. "least-bad"; action impacts sign-correct; all `co2Mode` values; `canRetry`; IST dates at 00:30 and 23:30. **Target ≥ 95% lines** |
| Route handlers | Vitest (handlers imported from `app/api`, `next/cache` mocked) | 200/400/401/404/413/429/503; problem+json fields and API.md anchors; health incl. CPCB down; CPCB cold/stale/down/empty body; weather down; Gemini valid / invalid → retry → rules / hang / per-reason `fallbackReason`; positional keys; rules never cached. Upstreams replaced with recorded fixtures |
| Database | `scripts/rls-check.ts` (`npm run check:rls`) | Two anonymous sessions: no cross-household select, update, delete or re-parenting; `create_household` twice returns one household |
| Components | Vitest + Testing Library | BreathRing incl. the WHO fallback, ImpactChip incl. `co2Mode`, HourStrip table fallback, What-If `aria-live`, share fallbacks, Retry visibility, example-family prefill, weather line hidden when null, no-air-data state, a second Delete succeeding |
| E2E | Playwright + `@axe-core/playwright`, `E2E_STUBS=1` (honoured only when `VERCEL_ENV !== 'production'`) | Onboarding with a granted, stubbed geolocation + the example family → every page; **zero serious/critical axe violations** on every page; one run with reduced motion, one at 320 px, one at 768 px |
| LLM eval | `npm run eval:ai` | 3 golden households + example-family Room Coach + 2 Ask refusal cases, en and hi (AI.md §5) |
| CI | GitHub Actions on `main` and `dev` | `npm ci && npm run lint && npm run typecheck && npm test && npm run build`, audit, secret grep; only the two public Supabase values as plain `env:` |

## 10. Code quality

ESLint (typescript-eslint strict + react-hooks + jsx-a11y) · Prettier · `tsc --noEmit` strict, `noUncheckedIndexedAccess` · no `any` · small modules (< 200 lines) · named exports · JSDoc on public `lib/core` functions with formula + source · root README with architecture, setup, sample inputs, prompt flow and an AI-vs-human split.

## 11. Deployment

| Piece | Where | How |
|---|---|---|
| App | Vercel (Git import, Hobby), functions in `bom1` | Env vars for Production and Preview: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, `DATA_GOV_IN_API_KEY`, `GEMINI_MODEL`, `GEMINI_DAILY_CAP`, `CPCB_RESOURCE_ID`. Env changes need a redeploy; Instant Rollback for code regressions |
| Database | Supabase, region Mumbai `ap-south-1` | Run `supabase/migrations/0001_init.sql`; enable anonymous sign-ins and raise their rate limit; Site URL = production URL |
| Keep-alive | Vercel Cron (daily, production) | Calls `/api/health`, which queries Supabase; a `503` shows as a failed cron run |

## 12. Observability

Structured JSON logs (`console.log(JSON.stringify({...}))`, visible in Vercel's runtime logs): `requestId`, route, status, latency, source used (cpcb/open-meteo), Gemini outcome and `fallbackReason`. Never log keys, JWTs, health flags or free text. `/api/health` returns `{ ok, version, cpcbAgeMin, aiAvailable, aiReason }`.
