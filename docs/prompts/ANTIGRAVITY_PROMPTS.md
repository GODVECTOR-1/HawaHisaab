# Antigravity prompts: HawaHisaab server, core maths & wiring (plan v10)

How to use:
- Open the repo root in Antigravity. Use **Planning mode** for AG-1, AG-6, AG-7, AG-8, AG-12a, AG-12b (multi-file); **Fast mode** is fine for the rest.
- Paste one prompt per task, in [PLAN.md](../PLAN.md) order. Each task's "Done when" in PLAN.md is the finish line. Review the agent's plan before approving; run the tests yourself before moving on.
- Every prompt assumes the agent reads the docs it names. They are the source of truth; where a doc and PLAN.md's task table disagree, PLAN.md wins.
- Keys: put them in `.env.local` yourself (names in [`.env.example`](../../.env.example)). Never paste keys into the agent chat.

Paste this **once** as a workspace rule (Antigravity → Customizations → Rules) so every task inherits it:

```
Project: HawaHisaab, PromptWars Challenge 6 (Urban Air Quality Assistant). One Next.js app (App Router) deployed on Vercel, npm, Node 24. Specs live in docs/; the build plan is docs/PLAN.md; follow docs/TRD.md for stack and structure.
Rules:
- TypeScript strict everywhere; no `any`; small modules (<200 lines); named exports.
- lib/core is pure (no I/O; no Date.now() inside functions: pass time in). Every public function has JSDoc with formula + source. All dates and clock times in Asia/Kolkata via lib/core/time.ts.
- lib/server/* files start with `import 'server-only'`. Server Components never read the Supabase session; only route handlers (through withRoute) and the browser client do.
- Numbers come from code; Gemini only writes words (docs/AI.md).
- Validate all inputs with zod; errors as RFC 9457 problem+json per docs/API.md; never log secrets, JWTs, health flags or free text.
- Write tests with every change (Vitest; `"test": "vitest run"`). Don't mark a task done until `npm run lint && npm run typecheck && npm test` passes.
- Commands run non-interactively (`--yes`, `--defaults`); never start a watcher or an interactive prompt.
- Prefer the standard library and existing deps; ask before adding a dependency.
- Never hardcode keys; read from the zod env (every secret optional); add any new variable to .env.example with a "where to get it" comment.
- No demo mode: every household is real and saved; "Use an example family" only prefills the onboarding form.
```

---

## C-1: CPCB live test (run first)

```
Read docs/TRD.md §4 and docs/SCIENCE.md §1. Write scripts/cpcb-probe.ts (run with `npx tsx scripts/cpcb-probe.ts`) that reads DATA_GOV_IN_API_KEY and CPCB_RESOURCE_ID from .env.local and calls
https://api.data.gov.in/resource/<CPCB_RESOURCE_ID>?api-key=<key>&format=json&limit=1000&offset=N
Build that URL in one function and never print or log it (log the resource id only). Page with offset until all records are fetched. Save ONLY the response bodies (never the URL) to test/fixtures/cpcb-sample.json and print: total records, distinct stations, distinct pollutant_id values, min/max last_update, 3 sample records, the byte size of each page, and whether values contain "NA".
Then report: field names exactly as returned, the last_update format and its time zone (IST expected), and whether pollutant_avg looks like a 24 h average or an hourly value (compare with min/max). If the call fails or returns no records, print the HTTP status and body and stop.
Done when: ≥ 100 records with today's last_update.
```

## AG-1: App scaffold

```
Read docs/TRD.md §1, §3, §9, §10, docs/DESIGN.md §4 and PLAN.md AG-1. Scaffold the one Next.js app at the repo root, non-interactively:
- If the V0-0 export is not in yet: `npx create-next-app@<pinned> <tmpdir> --ts --eslint --tailwind --app --use-npm --no-src-dir --import-alias "@/*" --disable-git --yes`, then move its files into the repo root, never its .gitignore (merge its node/next lines into the existing one, which already ignores .env*, keeps !.env.example, and ignores .gstack/). `npx shadcn@<pinned> init --defaults` if components.json is missing.
- package.json: scripts lint, typecheck (tsc --noEmit), test ("vitest run"), test:watch ("vitest"), build, start, format, eval:ai, check:rls; "engines": {"node": "24.x"}; an exact next version.
- tsconfig strict + noUncheckedIndexedAccess; eslint (typescript-eslint strict, jsx-a11y, react-hooks); Prettier; Vitest with a setup file that mocks next/cache (`unstable_cache: (fn) => fn`) and coverage threshold 95% lines for lib/core.
- lib/env.ts: zod env where every secret is optional (no Gemini key → aiAvailable false; no data.gov.in key → Open-Meteo, labelled) and every non-secret has a code default. A failed check throws ENV_INVALID naming each bad variable and its rule (never values) plus "set it in .env.local (see .env.example) or in Vercel → Environment Variables for Production and Preview, then redeploy", so build/start exit non-zero. A test asserts the schema keys equal the .env.example keys.
- vercel.json: "regions": ["bom1"]. app/manifest.ts: name, short_name, 192/512 px icons, theme colour, display 'standalone'.
- GET /api/health stub; a scaffold page showing yes/no for "Supabase configured", "Gemini configured", "data.gov.in configured".
- .github/workflows/ci.yml on pushes to main and dev: setup-node from package.json engines, npm ci, lint, typecheck, test, build, `npm audit --omit=dev --audit-level=high`, and `git grep -nE "api-key=[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{35}"; test $? -eq 1`; only NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY as plain env.
Done when: CI is green on the first push with only the public Supabase values.
```

## AG-2: AQI engine

```
Read docs/SCIENCE.md §1 and §9. In lib/core implement:
- constants.ts: CPCB NAQI breakpoint tables for pm25, pm10, no2, o3, co, so2, nh3 as continuous ranges, band thresholds, and a Constant<T> = { value, source, verified } type used for every scientific constant.
- aqi.ts: subIndex(pollutant, concentration), computeAqi(pollutants) → { aqi: number|null, band, dominant, subIndices }, bandFromAqi(aqi), bandFromPm25(pm25). Apply the validity rule (≥ 3 pollutants incl. pm25 or pm10). Severe interpolation per §1.3; cap 500.
- Tests covering every fixture in §1 plus: empty input, NA/negative values ignored, boundary values (30, 60, 250), extreme values (pm25 900 → 500).
```

## AG-3: Breath Budget engine

```
Read docs/SCIENCE.md §2 and §5. In lib/core implement dose.ts:
- types Block { start: 'HH:mm'; end: 'HH:mm'; place: Place; activity: Activity } and MemberProfile (mirrors the members table in supabase/migrations/0001_init.sql).
- buildDay(member, opts) → Block[] (default day rules in §2; handles blocks crossing midnight).
- computeDay(blocks, hourlyOutdoorPm25: number[24], roomIndoorPm25ByHour?: Record<roomId, number[24]>, ageGroup) → { twa, cigarettes, inhaledUg, perBlock[] }, with soFar(nowHour) and projected values.
- sensitivity(member) and okLimit(member) from §5.
Put the transport factors and breathing rates in constants.ts with sources and verified flags exactly as listed. Tests: the §2 fixture (adult, 120 µg/m³, 24 h → 5.5 cigarettes), metro vs auto ordering, a child's lower breathing rate giving lower µg but the same TWA, and midnight-crossing blocks.
```

## AG-4: Indoor room model

```
Read docs/SCIENCE.md §4. In lib/core implement indoor.ts:
- roomHourly(room, hourlyOutdoorPm25[24], options { purifierOnHours?: number[], windowOpenHours?: number[] }) → indoor PM2.5 per hour using the exact exponential solution per hour, starting from steady state.
- minutesToSafe(room, cNow, cOut, target=30) → number | null.
- ventilateNow(cIn, cOut) and bestVentilationHour(hourly, 6..22).
- windowHabit → open-hours mapping and CADR presets in constants.ts.
Tests: the §4 bedroom fixture (~20 min), unreachable case → null, the windows-open hour raising indoor toward outdoor, the purifier lowering steady state.
```

## AG-5: Forecast, actions, emissions, time, schemas

```
Read docs/SCIENCE.md §3, §6, §7, docs/API.md and docs/AI.md (fallback reasons). In lib/core implement:
- forecast.ts: scaleFactor(cpcbPm25, omComparable) clamped 0.5–3; adjustOutlook(omHourly, r0, nowIndex); cleanWindows(adjusted, okLimit, 6..22) returning the best 2 windows or a least-bad window.
- actions.ts: the action catalog from §6 as pure transformers + candidateActions(member, rooms, context) → { id, area, label, impact }[], where impact = computeDay(applied) − computeDay(base) (negative = better, as in API.md and ImpactChip). Filter: a saving of more than 0.05 cigarettes or qualitative relevance. CO₂-only actions (carpool, combine_trips) are qualitative unless their factor is verified.
- emissions.ts: commuteCo2(mode, km|minutes) with Impact.co2Mode: 'number' (verified factor) | 'qualitative' (deltaCo2g null, co2Direction 'lower'|'higher' from the sign) | 'none'. Impact.exposureQuantified covers exposure only.
- time.ts: IST helpers with Intl.DateTimeFormat({ timeZone: 'Asia/Kolkata' }): todayIst(now), hourIst(now), slotOf(now), parseCpcbLastUpdate(text) (IST, +05:30), formatClock(hhmm, lang) with ASCII digits.
- schemas.ts: zod schemas + inferred types for every request/response in docs/API.md (Band, SourceInfo, Weather, Impact, AirResponse, PlanRequest/Response, RoomCoachRequest/Response, AskRequest/Response, HouseholdDraft, Problem), the FallbackReason enum and canRetry(reason, aiAvailable) (true only for timeout/upstream/invalid_output while aiAvailable). The inferred types must equal v0's lib/types.ts.
Done when: ≥ 95% line coverage on lib/core; tests for all three co2Mode values and both directions; canRetry for every reason; todayIst and slotOf at 00:30 IST and 23:30 IST.
```

## AG-6: Route wrapper, health, CSP

```
Read docs/API.md (all), docs/TRD.md §2, §5, §6, §12 and PLAN.md AG-6. Build:
- lib/server/route.ts: withRoute({ auth: 'required'|'none', limit?: { perHour } }, handler). It: reads the body as bytes and returns 413 over 32768 (never trusts Content-Length); zod-validates input → 400 with issues (paths only); for auth 'required' builds the server Supabase client from request.cookies (writing refreshed cookies to the response) and calls auth.getUser() → 401; applies a per-IP limit keyed on ipAddress(request) ?? 'local' from @vercel/functions (IPv6 keyed on its /64 prefix) in a bounded, pruned in-memory map → 429 with retryAfter + Retry-After; maps errors to RFC 9457 problem+json with type = `${REPO_URL}/blob/main/docs/API.md#<code lowercase>`, code, fix, requestId (x-vercel-id, else crypto.randomUUID()); never puts err.message in INTERNAL; logs one structured JSON line per request (requestId, route, status, ms; no secrets, JWTs, health flags or free text). Node runtime; export maxDuration = 30 on Gemini routes.
- lib/server/supabase.ts: the server client factory used by withRoute (server-only).
- GET /api/health (withRoute, 60/h): { ok, version, cpcbAgeMin, aiAvailable, aiReason: 'no_key'|'cap'|'auth'|null }; ok = env valid AND one cheap Supabase query succeeded; 503 when ok is false; CPCB age and AI state are informational only. The AI part comes from a live models.get(GEMINI_MODEL) probe (2 s timeout, no tokens, result kept 10 min per instance).
- next.config: production-only headers (NODE_ENV === 'production'): the CSP written out in docs/TRD.md §6 plus X-Content-Type-Options and Referrer-Policy.
- scripts/rls-check.ts (`npm run check:rls`): two anonymous sessions against the real project (.env.local); B can't select, update, delete or re-parent (update household_id) into A's rows; calling rpc('create_household') twice returns the same household id.
Tests (route handlers imported from app/api): 200/400/401/404/413 (including a chunked body with no Content-Length)/429/503, health 200 and 503, health 200 with CPCB down, each aiAvailable/aiReason case, problem+json fields present, and every problem code's anchor exists in docs/API.md.
```

## AG-7: Air, weather and places

```
Read docs/TRD.md §4, docs/API.md (/api/air, /api/places) and docs/SCIENCE.md §1, §3. Use test/fixtures/cpcb-sample.json from C-1.
- lib/server/cpcb.ts: the station index is one unstable_cache(buildStationIndex, ['cpcb-index', SCHEMA_V], { revalidate: 900 }) entry. Inside it, fetch every page with cache: 'no-store', validate (≥ 100 records, parseable IST last_update via lib/core/time.ts), and throw on a bad, empty or error response (a thrown build isn't cached, so the last good index stays). Keep the index compact (far under 2 MB). nearest(lat, lon) via haversine; > 50 km → none; older than 3 h → stale. A request races the index against 3 s; if the index loses, the request serves Open-Meteo and the build is NEVER aborted: hand its promise to after() from next/server so it fills the cache for the next request.
- lib/server/openmeteo.ts (air quality + weather + geocoding): fetch(url, { cache: 'force-cache', next: { revalidate } }) with timezone=Asia/Kolkata and lat/lon rounded to 0.1° in every URL. Air quality hourly pm2_5, pm10, nitrogen_dioxide, ozone, carbon_monoxide, sulphur_dioxide, past_days=1, forecast_days=2, revalidate 1800. Weather current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,weather_code,is_day (mapped to Weather.code and Weather.isDay; Today's sky reads them), revalidate 900; a weather failure returns weather: null. Geocoding countryCode=IN, count=10, revalidate 86400.
- GET /api/air (withRoute, 120/h): lat 6–38, lon 68–98, 2 decimals → AirResponse built with lib/core (computeAqi, scaleFactor, adjustOutlook, cleanWindows) plus weather. Open-Meteo with source.kind 'model_estimate' when CPCB is down, stale > 3 h, or > 50 km away. 502 AIR_UNAVAILABLE (upstream reasons, lastGoodAt, retryAfter 60, never a URL) only if both fail. Cache-Control: public, max-age=300.
- GET /api/places?q= (withRoute, 120/h): zod q 2–64 chars → { places } from Open-Meteo geocoding; works with CPCB down.
- plan, room-coach and ask read air the same non-waiting way.
Tests on fixtures: CPCB OK, stale, down, > 50 km, cold index slower than 3 s (that request serves Open-Meteo, the next serves CPCB), empty or error body keeps the last good index, IST last_update parsed, weather down → 200 with weather null, both down → 502; places works with CPCB down.
```

## AG-8: Gemini plan + eval harness

```
Read docs/AI.md fully, docs/API.md (/api/plan) and docs/SCIENCE.md §5–6.
- lib/server/gemini.ts: runGemini(), the one wrapper over @google/genai for plan, room-coach and ask: GEMINI_API_KEY and a pinned stable GEMINI_MODEL; thinking off or minimal for that model generation; 7 s total budget (retry only if ≥ 3 s remain); the 120/h per-IP gate (cache hits don't count) → 'limit'; GEMINI_DAILY_CAP per instance → 'cap'; maps every failure to fallbackReason per the AI.md table; tracks aiAvailable (auth/permission errors in the last 10 min).
- Prompt v3 verbatim from AI.md §1 + responseSchema with an enum of the candidate action ids; export PROMPT_V. Members and rooms go in by positional keys (m1…, r1… in sort order), never UUIDs; map keys back to ids after validation.
- Validator per AI.md §4: action ids per member, member keys exist, Devanagari digits → ASCII, tokens PM2.5/PM10/N95/CO2 allowed, then only clock forms; any member failing → whole-plan fallback. One retry with the errors appended if time allows; else the rules fallback (en + hi templates, names the member, a forecast clock time).
- POST /api/plan (withRoute auth 'required'): load household, members and rooms in one nested select (404 if missing); air the non-waiting way; build days and candidateActions with lib/core; input_hash = sha256 of the id-free input; plans read cache on (household_id, for_date, input_hash) unless force: true, then upsert; a shared unstable_cache for identical inputs (key parts [input_hash, GEMINI_MODEL, PROMPT_V, VERCEL_GIT_COMMIT_SHA], revalidate 6 h) whose function throws on any fallback and never reads plans; rules plans never cached or stored; attach impacts and budgets from lib/core; return PlanResponse with aiAvailable, fallbackReason, generatedAt and the air band.
- scripts/eval-ai.ts (`npm run eval:ai`): 3 golden households (example family Delhi, single commuter Mumbai, Lucknow senior couple without a purifier) in en and hi against the real model; exits 1 naming GEMINI_API_KEY when unset; prints GEMINI_MODEL, language, gemini/rules count per case and max latency; exits 1 if any case fell back. Save the raw outputs of the first run as validator fixtures.
Tests with a fake Gemini: valid → gemini; bad actionId → retry → rules; Gemini hangs → rules in < 8 s (warm air fixture); force bypass + upsert; rules not cached; two members get different items on both the Gemini and the rules path; fallbackReason per case; partial validation → whole-plan fallback; Hindi clock time allowed, other Hindi digits rejected; "PM2.5" and "N95" allowed; a cached plan served to a second household with the same input carries that household's member ids; 404 for another sign-in's household.
```

## AG-12a: Wire the first vertical slice

```
The v0 screens (V0-0…V0-3) are in app/ and components/. Read docs/DESIGN.md, docs/API.md, docs/DATABASE.md, docs/PRD.md F1–F6, F9, F10 and PLAN.md "Screens & states".
- lib/supabase: the browser client (@supabase/ssr). Welcome → onboarding: "Use my location" calls navigator.geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }) only on tap and rounds to 0.01°; denied/timeout → city search via /api/places; outside India → "India only". lib/example-family.ts holds the example family from docs/DATABASE.md for "Use an example family" (a prefill only). Save = supabase.auth.signInAnonymously() then one supabase.rpc('create_household', { payload }); never client-side inserts; error state + retry; Supabase's sign-in 429 shows "Try again in a few minutes".
- lib/api.ts: typed fetch client for /api/* (same origin, cookies), zod-parsed responses, problem+json → UI copy (429 copy from retryAfter).
- Today, Family plan, BreathRing + a minimal What-If (commute-mode toggle) and Budget/[member] on lib/core in the browser (replace simulate-mock), a small indoor card on Today from lib/core/indoor.ts (no Gemini). Air and plan fetched in parallel (hero first). Today refreshes air and weather on window focus and every 15 min, showing "Updated HH:MM". Replace lib/types.ts imports with lib/core/schemas types; delete each mock only after its screen is wired.
- Wire the t() helper from lib/i18n.ts to the household language (no second helper); LangToggle in the Today header; ASCII digits in both languages. Show only tabs whose pages exist. Keep all v0 styling and prefers-reduced-motion behaviour.
Done when: `next build && next start` locally: your live location + the example family → Today shows ≥ 2 members with different top moves and the current weather; the hero renders before the plan; a cleaner commute updates the result bar and shifts SkyGradient.improvement; every visible tab opens a working page.
```

## K-2: Keep-alive cron (after D-0)

```
Add a daily Vercel Cron job to vercel.json (production only, within the Hobby limit) that calls GET /api/health. Document in README's runbook that a 503 shows up as a failed cron run.
Done when: the cron is listed in the Vercel dashboard and a manual run (or curl to production /api/health) returns 200.
```

## D-0, D-1, D-2: Deploy steps (you, with the agent's help)

```
D-0: Give me the click-by-click steps to import this GitHub repo into Vercel (framework Next.js, root of the repo), add the env vars from .env.example for Production and Preview, deploy the scaffold (the /design page deleted first), and set the Supabase Site URL to the production URL with the preview URL pattern in redirect URLs. Then check: /api/health ok on the production URL, functions running in bom1, scaffold page "Supabase configured: yes".
D-1: After block 3, list the checks for the production deploy from main: incognito on a phone and a laptop, onboarding with live location + the example family works; /api/health ok with a non-null cpcbAgeMin; /design returns 404; every visible tab opens a working page.
D-2: After attempt 1, create branch dev; all new work goes there and is tested on its Vercel Preview URL; main moves only at a resubmission.
```

## AG-9: Room Coach

```
Read docs/AI.md §2, docs/API.md (/api/room-coach), docs/SCIENCE.md §4. Implement POST /api/room-coach like /api/plan through runGemini: lib/core computes indoorPm25Now, band, minutesToSafe (null = unreachable), ventilateNow + reason, bestVentilationHour and candidate indoor actions; Gemini writes explanation + tips with the same validation/fallback pipeline and positional room keys; en + hi fallback templates; a household with no rooms returns rooms: []. Add an example-family Room Coach case to eval:ai.
Done when: tests pass; explanations and tips name the household's real rooms.
```

## AG-12b: All three hooks live

```
Wire V0-4: the full What-If panel, the Room Coach screen (/api/room-coach), Settings with language, edit family/home, "Update location" (the onboarding location flow; updates households.lat/lon/place_label), "How we estimate", and "Delete my data" (delete the household, cascade; an already-deleted household counts as success; then sign out → Welcome with the toast "Your data was deleted"). Add the A6 items: the text share (navigator.share; AbortError does nothing; else clipboard + toast; else a copy-by-hand dialog) and Retry with AI (only when canRetry(fallbackReason, aiAvailable); disabled while pending; sends force: true).
Done when: all three hooks are live and Delete removes the household.
```

## AG-10: Ask (function calling)

```
Read docs/AI.md §3–4 and docs/API.md (/api/ask). Implement POST /api/ask (withRoute auth 'required', 60/h) through runGemini with function calling and 4 tools (get_air_now, get_outlook, get_household, simulate_choice) that read the household and air from the session only; simulate_choice rejects a member key that isn't in the session household. At most 4 tool calls, each Gemini round within the 7 s budget and the loop within 15 s (else 200 { answer: null, fallbackReason: 'timeout' }); wrap the user text in <user_message>; message ≤ 1000 chars, history ≤ 10; return { answer, fallbackReason, refusal, toolsUsed, sources }; a Gemini failure mid-loop returns 200 { answer: null, fallbackReason }. Wire the V0-4 Ask page; when aiAvailable is false it shows "AI is unavailable right now" plus the Today summary. Add the off-topic and diagnosis cases to eval:ai.
Done when: tool round-trip test; a tool call naming another household's member is rejected; replies about current air cite source + observed time; one UI round trip (question → answer with source).
```

## AG-8b: Run the evals

```
Run `npm run eval:ai` and paste the printed metrics (model, language, gemini/rules counts, max latency, any fallbacks) into docs/AI.md §6 as the v3 result row, with one good and one failed output as examples.
```

## AG-14: Tests & accessibility gate

```
Read docs/TRD.md §8–9 and docs/DESIGN.md §7. Add:
- Component tests (Vitest + Testing Library): BreathRing incl. the WHO fallback, ImpactChip incl. co2Mode, HourStrip table fallback, What-If aria-live, share fallbacks, the Retry button shown only for timeout/upstream/invalid_output and hidden after limit/cap/upstream_busy, the example-family prefill (fills the form and stays editable), the weather line hidden when weather is null, the no-air-data state, a second Delete succeeding.
- One Playwright E2E with @axe-core/playwright (reporter [['list'], ['html', { open: 'never' }]], `npx playwright install --with-deps chromium` in CI, a webServer running `next start`): a context with geolocation set and the permission granted → onboarding with the example family → every page, zero serious/critical axe violations on each; reuse one signed-in session (storageState); E2E_STUBS=1 fixtures for Gemini, CPCB and Open-Meteo (honoured only when VERCEL_ENV !== 'production'); plus one run with reducedMotion: 'reduce', one at 320 px and one at 768 px.
- Wire both into CI with only the two public Supabase values as plain env (the E2E uses the live Supabase project, so a Supabase outage turns CI red).
Done when: CI is green.
```

## AG-15: Performance

```
Run Lighthouse (mobile) on /today with a saved example household and fix the top issues until Performance ≥ 85, Accessibility ≥ 95, Best Practices ≥ 95: lazy-load charts and the chat, next/font subsets (Noto Sans Devanagari only when Hindi is active), no layout shift from the skeletons, cap particles, memoise lib/core computations per member. If Performance is still short, drop in this order: particles → backdrop blur → gradient drift.
```

## AG-16: README + licence

```
Rewrite the root README.md for the final submission: first screen = live link + a screenshot of two family members' different advice side by side; one-line pitch; the problem → solution mapped to the 3 areas of the challenge; features; an architecture diagram (mermaid) of the one Next.js app on Vercel; the prompt flow (AI.md §1–4: input → schema → validator → retry → fallback); the stack and why each tool was chosen; a one-block copy-paste quickstart marking the Gemini and data.gov.in keys optional, Node 24, the Supabase checklist (create project → paste SQL → enable anonymous sign-ins); "Try it" steps with the example family as sample input; testing commands; the runbook incl. the GEMINI_DAILY_CAP=0 kill switch; the assumptions & constants table (from SCIENCE.md, with verified flags); a "What GenAI did vs what humans designed" table (docs/AI.md §7); data attribution & licences (CPCB/data.gov.in, Open-Meteo CC BY 4.0, Berkeley Earth); a disclaimer (estimates, not medical advice). Add an MIT LICENSE.
Done when: a fresh clone in a temp folder, following the quickstart block exactly, reaches Today with the example family; record the minutes as local TTHW (target ≤ 10).
```
