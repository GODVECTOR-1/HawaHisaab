# API contract: Next.js route handlers (`app/api/*`)

One Next.js app on Vercel (functions in `bom1`, Mumbai). The UI calls these routes on the same origin, so there is no base URL and no cross-origin setup. All bodies are JSON. Types are zod schemas in `lib/core/schemas.ts`, shared by the UI and the server (the inferred types equal v0's `lib/types.ts`).

**Auth:** the Supabase **cookie session**. Saving onboarding signs the person in anonymously. 🔒 routes run inside `withRoute({ auth: 'required' })`, which builds the server Supabase client from `request.cookies`, calls `auth.getUser()` and writes refreshed cookies to the response. There is no `Authorization` header.

**Per-IP limits** (key `ipAddress(request) ?? 'local'`, IPv6 by /64 prefix; per function instance, best effort): `air` 120/h, `places` 120/h, `ask` 60/h, `health` 60/h, `plan` 240/h, `room-coach` 240/h → `429 RATE_LIMITED`. `plan` and `room-coach` also pass the Gemini gate (120/h per IP, cache hits free) inside `runGemini`, which bites first and returns `200` with the rules output and `fallbackReason: 'limit'`; their route limit only caps database and air reads.

**Body cap:** 32 KB measured on the bytes read (not `Content-Length`) → `413`.

---

## Errors (RFC 9457 `application/problem+json`)

Every non-2xx response:

```ts
interface Problem {
  type: string;        // `${REPO_URL}/blob/main/docs/API.md#<code in lowercase>` (REPO_URL is a constant in lib/server/route.ts)
  title: string;
  status: number;
  detail: string;
  code: ProblemCode;
  fix: string;         // what the caller should do next
  retryAfter?: number; // seconds; also sent as a Retry-After header on 429/502/503
  issues?: { path: string; message: string }[]; // 400 only; paths, never the received values
  requestId: string;   // x-vercel-id, or crypto.randomUUID() locally; also on every log line
}
```

A route test checks that every code below has its anchor in this file.

### `BAD_REQUEST`
400. zod validation failed; `issues` lists the paths. Fix: correct the listed fields.

### `UNAUTHENTICATED`
401. No valid session. Fix: "finish onboarding to sign in, then retry".

### `NOT_FOUND`
404. Household (or room) not found or not owned; the same response either way, so ownership isn't leaked.

### `PAYLOAD_TOO_LARGE`
413. `detail` states the size vs 32768 bytes.

### `RATE_LIMITED`
429. `detail` names the limit; `retryAfter` = seconds to the window reset. UI copy: "Too many requests from your network, try again in N min".

### `AIR_UNAVAILABLE`
502. Both CPCB and Open-Meteo failed. Extra fields: `upstreams: { cpcb: string, openMeteo: string }` (a reason per source, never an upstream URL), `lastGoodAt: string | null`, `retryAfter: 60`.

### `PLACES_UNAVAILABLE`
502. Open-Meteo geocoding failed (city search only; the rest of the app is unaffected). Extra field: `upstream` (a reason, never a URL), `retryAfter: 60`.

### `DB_UNAVAILABLE`
503. Supabase did not answer. Reads have no side effects; household creation is safe to retry because `create_household` returns the existing household. Retry at most 3 times.

### `INTERNAL`
500. Generic message; never `err.message`.

---

## Shared types

```ts
type Band = 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very_poor' | 'severe';
type Lang = 'en' | 'hi';
type FallbackReason = 'timeout' | 'upstream' | 'upstream_busy' | 'unavailable' | 'invalid_output' | 'safety' | 'limit' | 'cap';

interface SourceInfo {
  kind: 'cpcb_station' | 'model_estimate'; // drives the badge text
  name: string;                            // "CPCB · Anand Vihar" | "Open-Meteo (CAMS)"
  distanceKm: number | null;               // station distance; null for model estimates
  observedAt: string;                      // ISO 8601 with +05:30
  stale: boolean;                          // CPCB older than 3 h
}

interface Weather {                        // Open-Meteo current weather
  tempC: number; humidityPct: number; windKmh: number; windDirDeg: number; precipMm: number;
  code: number;     // WMO weather_code (0 clear … 61 rain … 95 thunderstorm); drives Today's sky
  isDay: boolean;   // Open-Meteo is_day
  observedAt: string;
}

interface Impact {
  deltaCig: number | null;                 // negative = better
  deltaPct: number | null;
  deltaUg: number | null;
  exposureQuantified: boolean;             // false → "not quantified" (exposure only)
  co2Mode: 'number' | 'qualitative' | 'none';
  deltaCo2g: number | null;                // set only when co2Mode = 'number'
  co2Direction: 'lower' | 'higher' | null; // set when co2Mode = 'qualitative'
}
```

`canRetry(reason, aiAvailable)` and the `FallbackReason` enum are exported from `lib/core/schemas.ts`; the reason mapping is the table in [AI.md](AI.md#fallback-reasons).

---

## `GET /api/health` (public, 60/h per IP)

`200 | 503 { ok: boolean, version: string, cpcbAgeMin: number | null, aiAvailable: boolean, aiReason: 'no_key' | 'cap' | 'auth' | null }`

`ok` = env valid AND one cheap Supabase query succeeded; `503` when `ok` is false. CPCB age and AI state are informational and never cause a `503`. The AI part comes from a live `models.get(GEMINI_MODEL)` probe (2 s timeout, no tokens; result kept 10 min per instance). The daily Vercel Cron calls this route to keep Supabase awake.

## `GET /api/places?q=delhi` (public, 120/h per IP)

`q`: 2–64 characters (the client debounces 300 ms). Open-Meteo geocoding with `countryCode=IN`, no key, cached 24 h; works when CPCB is down.

`200 { places: { name: string, admin1: string | null, lat: number, lon: number }[] }` (at most 10; lat/lon rounded to 0.01° so they pass `/api/air`). Errors: `400`, `429`, `502 PLACES_UNAVAILABLE`.

## `GET /api/air?lat=28.61&lon=77.21` (public, 120/h per IP)

`lat` 6–38 and `lon` 68–98 (India), at most 2 decimals; otherwise `400`.

```ts
200 {
  location: { lat: number; lon: number; label: string };
  now: {
    aqi: number | null;          // null when the CPCB validity rule fails
    band: Band;                  // from AQI, or from PM2.5 when aqi is null
    dominant: string | null;     // 'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3' | 'nh3'
    pm25: number | null;
    source: SourceInfo;          // nearest CPCB station within 50 km, else the Open-Meteo estimate
  };
  outlook: { time: string; pm25: number; band: Band }[];   // hourly, adjusted (SCIENCE §3)
  cleanWindows: { start: string; end: string; meanPm25: number; leastBad: boolean }[];
  weather: Weather | null;       // null if Open-Meteo weather failed; never fails the request
  today: number[] | null;        // today's adjusted hourly PM2.5, IST 00–23 (24 values; the series the plan used); null without PM2.5 data
  updatedAt: string;
}
```

Sources: the CPCB station index (one cached entry, refreshed every 15 min; a cold request waits at most 3 s, then serves Open-Meteo labelled "Model estimate" while the CPCB build finishes in the background), Open-Meteo air quality (30 min) and weather (15 min), all in IST. Errors: `400`, `429`, `502 AIR_UNAVAILABLE` only if both CPCB and Open-Meteo fail. `Cache-Control: public, max-age=300`.

## 🔒 `POST /api/plan`

```ts
req  { householdId: string; date?: string /* YYYY-MM-DD, default today IST */; lang: Lang; force?: boolean }
200  {
  planId: string | null;           // null for rules plans (never stored)
  generatedBy: 'gemini' | 'rules'; // 'rules' → "Quick plan (no AI)" chip
  model: string | null;
  generatedAt: string;
  fallbackReason: FallbackReason | null;  // null for Gemini plans
  aiAvailable: boolean;
  cached: boolean;                 // true when served from `plans` or the shared cache
  air: { band: Band; aqi: number | null };  // the air this plan was written for
  headline: string;
  members: {
    memberId: string;
    summary: string;
    budget: { cigToday: number; ugToday: number; twa: number };   // from lib/core
    slots: {
      slot: 'morning' | 'afternoon' | 'evening';
      items: { actionId: string; kind: 'do' | 'avoid'; text: string; why: string; impact: Impact; when?: { start: string; end: string } }[];
    }[];
  }[];
  household: { actionId: string; text: string; why: string; impact: Impact }[];   // indoor + sustainable tips
}
```
- Loads household, members and rooms with the caller's session (RLS) in one nested select; `404` if not found or not owned.
- `impact` and `budget` come from `lib/core`, never from Gemini.
- `plans` is a read cache keyed on `(household_id, for_date, input_hash)`; `force: true` skips the read and upserts. A shared cache serves any household with an identical id-free input. Rules plans are never cached or stored.
- Gemini failure → `200` with `generatedBy: 'rules'` and a `fallbackReason`. Errors: `400`, `401`, `404`, `413`, `503`.

## 🔒 `POST /api/room-coach`

```ts
req  { householdId: string; roomId?: string; lang: Lang }
200  {
  generatedBy: 'gemini' | 'rules';
  fallbackReason: FallbackReason | null;
  aiAvailable: boolean;
  rooms: {
    roomId: string; name: string; kind: string;
    indoorPm25Now: number; band: Band;
    minutesToSafe: number | null;  // null = can't reach a safe level today
    ventilateNow: boolean; ventilateReason: string;
    bestVentilationHour: string | null;
    explanation: string;           // Gemini or template, plain text
    tips: { actionId: string; text: string; impact: Impact }[];
  }[];
}
```
A household with no rooms returns `rooms: []` (the UI shows its empty state).

## 🔒 `POST /api/ask` (60/h per IP)

```ts
req  { householdId: string; message: string /* ≤ 1000 */; history: { role: 'user' | 'model'; text: string }[] /* ≤ 10 */; lang: Lang }
200  {
  answer: string | null;           // null when Gemini failed; fallbackReason says why
  fallbackReason: FallbackReason | null;
  refusal: 'off_topic' | 'diagnosis' | null;
  toolsUsed: ('get_air_now' | 'get_outlook' | 'get_household' | 'simulate_choice')[];
  sources: SourceInfo[];
}
```
At most 4 tool calls; each Gemini round within the 7 s budget and the whole loop within 15 s (else `answer: null, fallbackReason: 'timeout'`). Tools read the household and air from the session; a member key that isn't in the session household is rejected.

---

## Database calls from the browser (no route)

The browser Supabase client talks to Postgres directly under RLS (`owner_id = auth.uid()`):
- **Save onboarding:** `supabase.auth.signInAnonymously()`, then `supabase.rpc('create_household', { payload })`, one transaction; it returns the existing household if this sign-in already has one.
- **Edit family, home, language, location:** `update` / `insert` / `delete` on `members`, `rooms`, `households`.
- **Delete my data:** `delete from households where id = …` (cascades to members, rooms, plans), then sign out. Deleting an already-deleted household counts as success.

## Client-side only

The What-If simulator and the indoor card run `lib/core` in the browser (`computeDay`, `applyAction`, `roomState`). The Ask tool `simulate_choice` calls the same functions on the server.

## Status codes summary

| Code | When |
|---|---|
| 200 | OK, including degraded results (`generatedBy: 'rules'`, `source.kind: 'model_estimate'`, `weather: null`) |
| 400 | `BAD_REQUEST` |
| 401 | `UNAUTHENTICATED` |
| 404 | `NOT_FOUND` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 429 | `RATE_LIMITED`, with `retryAfter` |
| 500 | `INTERNAL` |
| 502 | `AIR_UNAVAILABLE`, `PLACES_UNAVAILABLE` |
| 503 | `DB_UNAVAILABLE`, or `/api/health` when `ok` is false |
