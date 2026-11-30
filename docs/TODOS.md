# TODOS

Deferred work from the /autoplan review of docs/PLAN.md (28 Nov 2026). None of this blocks the Challenge 6 submission.

## Weekly breath-budget trend (`dose_log`)
- **What:** Store each member's daily TWA / inhaled µg / cigarettes and show a 7-day trend.
- **Why:** Shows progress over time; motivates sustained behaviour change.
- **Pros:** Retention; a nice chart for the demo. **Cons:** An extra table, a write path and a chart; no value on day 1.
- **Context:** Was P1 in PRD §7 and in the first migration; removed by CEO amendment A5. Schema sketch lives in git history of `supabase/migrations/0001_init.sql`.
- **Effort:** human M / CC S. **Priority:** P2. **Depends on:** the core exposure engine (`lib/core/dose.ts`).

## GRAP stage card
- **What:** Show Delhi-NCR's current GRAP stage and only the rules that affect this household.
- **Why:** Rivals (SaansCompass) show it; useful for Delhi users.
- **Pros:** Official context. **Cons:** A new data source with no stable API; Delhi-only.
- **Context:** Deferred by CEO-11. Needs a reliable source of the current stage first.
- **Effort:** human M / CC S. **Priority:** P3.

## Hindi read-aloud
- **What:** Read the plan aloud with the browser's `speechSynthesis` (`hi-IN`).
- **Why:** Helps elderly users and low-literacy households.
- **Pros:** Native API, no dependency. **Cons:** Voice availability varies by device.
- **Context:** Deferred by CEO-10.
- **Effort:** human S / CC S. **Priority:** P3.

## Turnstile CAPTCHA on anonymous sign-in
- **What:** Enable Supabase's CAPTCHA protection for anonymous sign-ins.
- **Why:** Stops bots creating unlimited anonymous users.
- **Pros:** Abuse protection. **Cons:** Extra setup; friction for judges.
- **Context:** Deferred by CEO-12; recommended in docs/DATABASE.md.
- **Effort:** human S / CC S. **Priority:** P3.

## Streaming chat
- **What:** Stream `/api/ask` replies token by token (SSE).
- **Why:** Feels faster. **Cons:** More moving parts; tests get harder.
- **Context:** Was cut #1 in plan v1; recorded as deferred in CEO review row 23.
- **Effort:** human S / CC S. **Priority:** P3.

## Magic-link account upgrade
- **What:** Let an anonymous user link an email (Supabase magic link) to keep data across devices.
- **Why:** Retention beyond one browser. **Cons:** Email setup, redirect URLs.
- **Context:** PRD F1 P1 item; deferred in CEO review row 23.
- **Effort:** human S / CC S. **Priority:** P3.

## CSP nonces
- **What:** Replace `script-src 'unsafe-inline'` with per-request nonces via middleware.
- **Why:** Stronger XSS protection. **Cons:** Forces dynamic rendering; more config.
- **Context:** Plan v3 AG-6 ships a written-out CSP with 'unsafe-inline' to avoid breaking App Router hydration.
- **Effort:** human M / CC S. **Priority:** P3.

## Image share card
- **What:** One-tap image of today's family plan for WhatsApp.
- **Why:** Richer than the text share.
- **Context:** Replaced for now by the text share (CEO amendment A6).
- **Effort:** human M / CC S. **Priority:** P3.

## Shared rate limits and Gemini cap across instances
- **What:** Move the per-IP limits and `GEMINI_DAILY_CAP` from per-instance memory to a shared store (Upstash Redis or Vercel KV).
- **Why:** Today each function instance keeps its own counters, so the real cap is the cap times the number of instances.
- **Pros:** A true daily cap and fairer limits. **Cons:** A new dependency, a network hop on every limited request, one more key.
- **Context:** Accepted as best effort for the hackathon (CEO A2; eng review M9). If taste d3's paid tier is used, the project's requests-per-day quota is the hard cap meanwhile.
- **Effort:** human S / CC S. **Priority:** P3. **Depends on:** AG-6 `withRoute`, `runGemini`.

## Remove the anonymous auth user on "Delete my data"
- **What:** A `security definer` SQL function `delete_me()` (with `search_path = ''`) that deletes `auth.users` where `id = auth.uid()`; every table already cascades from `owner_id`.
- **Why:** Delete currently removes the household but leaves the anonymous sign-in record (no personal data in it).
- **Pros:** Complete deletion. **Cons:** A security-definer function is extra attack surface and needs its own test.
- **Context:** Eng review LOW finding; the plan forbids a service-role key, so this is the only way to remove the auth row.
- **Effort:** human S / CC S. **Priority:** P3. **Depends on:** AG-12b Delete my data.

## E2E against a local Supabase in CI
- **What:** Run `supabase start` in GitHub Actions and point the Playwright E2E at it instead of the live project.
- **Why:** The E2E now creates anonymous users on the live project every push and fails when Supabase is down.
- **Pros:** Hermetic CI. **Cons:** Docker in CI, slower runs, migration kept in sync with the local stack.
- **Context:** Accepted for the hackathon (eng review LOW finding); AG-14 notes it.
- **Effort:** human M / CC S. **Priority:** P3. **Depends on:** AG-14.

## Structured times and durations in Gemini output
- **What:** Ask Gemini for `at: "07:30"` and `minutes: 30` fields that the UI formats, instead of policing digits in free text.
- **Why:** Removes the digit validator's edge cases entirely.
- **Pros:** Simpler validator, localised formatting. **Cons:** A schema and prompt change, new eval baselines.
- **Context:** Eng review H1; the plan instead allows the tokens `PM2.5`, `PM10`, `N95`, `CO2` and uses a `responseSchema` enum for action ids.
- **Effort:** human M / CC S. **Priority:** P3. **Depends on:** AG-8 validator, eval:ai.
