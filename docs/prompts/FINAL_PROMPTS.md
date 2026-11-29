# Final prompts: scoring pass (after D-2)

The judges score six areas out of 100: **Code Quality, Security, Efficiency, Testing, Accessibility, Problem Statement Alignment**. Paste these into Antigravity **in order, one per chat, Planning mode**. Each ends with a "Done when"; paste the report back to Claude Code for a short check. The workspace rule from ANTIGRAVITY_PROMPTS.md still applies.

**Before F1 (you, 5 minutes, Vercel → hawa-hisaab → Settings → Environment Variables):**
1. Supabase → Project Settings → Integrations → Vercel: disconnect it (or turn off env sync), so it stops re-adding admin keys.
2. In Vercel delete `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, the other unused `SUPABASE_*` (PROJECT_REF, URL, ANON_KEY, PUBLISHABLE_KEY) and `E2E_STUBS`. Redeploy.
3. `git pull` in the repo (Antigravity pushed f8bc5f8; the Budget gradient change is still local and uncommitted).

---

## F1: Security and code quality

```
Read PLAN.md (CC-1, Security sections), docs/API.md, docs/TRD.md §6. Do a security and code-quality pass on the whole repo, then fix what you find:
- Security: every app/api route goes through withRoute with zod input, the right auth and a rate limit; no route trusts ids from the client without checking the household belongs to the session; no secret, key, JWT, health flag or free text in any log line, error body or client bundle (grep the .next/static output for "AIza", "api-key", "service_role", "sb_secret"); CSP and security headers present in production; `npm audit --omit=dev` clean; run `npm run check:rls` and keep it passing. Add `SECURITY.md` (what is protected, how: RLS, anonymous auth, no service-role key, per-IP limits, Gemini budget, key handling).
- Code quality: ESLint to 0 errors AND 0 warnings (use next/image or a justified one-line disable for the SVG logo); turn on noUncheckedIndexedAccess for the whole repo (tsconfig.strict.json covers app/ and components/ too) and fix what it finds, including the WebGL components; delete dead code and leftover mocks (lib/household.ts sample data, any unused component, unused exports: run `npx knip` or equivalent and act on it); no file over ~250 lines without a reason; consistent naming; short JSDoc on every exported function in lib/.
Done when: lint 0 errors 0 warnings, both typechecks, all tests, build and audit pass; check:rls passes; SECURITY.md exists; a list of what you changed and why.
```

## F2: Testing (short AG-14)

```
Read PLAN.md AG-14. Add the missing tests, keeping it lean:
- Component tests (Vitest + Testing Library): BreathRing (incl. the WHO fallback), ImpactChip (all three co2Mode values), HourStrip table fallback, PlanStatusChip retry shown only for timeout/upstream/invalid_output, What-If result bar aria-live, weather line hidden when weather is null, Delete my data confirm flow, Share fallback dialog.
- One Playwright E2E (`npm run e2e`, non-interactive reporter) with E2E_STUBS=1 fixtures for Gemini, CPCB and Open-Meteo: Welcome → onboarding (geolocation granted, example family, default home) → Today → Family → Budget (apply metro) → Home → Ask (one question) → Settings → Delete my data. Run @axe-core/playwright on every page: zero serious/critical violations. Run the walk at 320 px, 768 px, and once with reducedMotion 'reduce'.
- Add the E2E job to CI (uses the public Supabase values from repository Variables).
- Print a coverage summary in the README later (keep lib/core ≥ 95% lines).
Done when: all unit/component tests and the E2E pass locally and in CI; axe reports 0 serious/critical on every page at both widths.
```

## F3: Accessibility and efficiency (AG-15)

```
Read PLAN.md AG-15 and docs/DESIGN.md. Measure, then fix:
- Accessibility: every page has one h1, landmarks (header/main/nav), skip link to main, visible focus rings, 44 px touch targets, labels on every input/select, aria-live for changing numbers, colour contrast ≥ 4.5:1 for text in light and dark mode (check text over the WebGL skies and the Budget gradient), lang attribute switches with Hindi, reduced motion stops all animation (CloudSky, Precipitation, SoftAurora, Watercolor, budget gradient, JellyRadio).
- Efficiency: run Lighthouse mobile on /, /onboarding and /today with a saved example household (production build, `next start`). Targets: Performance ≥ 90, Accessibility ≥ 95 (aim 100), Best Practices ≥ 95, SEO ≥ 90. Likely wins: pause WebGL canvases when offscreen or the tab is hidden (some already do: make all consistent), lower DPR on mobile, lazy-load heavy client components, load the Devanagari font only when Hindi is active, cache headers on /api/air (already max-age=300) and static assets, no layout shift from the hero. Add metadata (title/description/Open Graph) per page.
Done when: the four Lighthouse scores per page are recorded in docs/SUBMISSION.md and meet the targets; tests still pass.
```

## F4: Problem alignment, AI quality, keep-alive (AG-8b, C-2, K-2)

```
Read CHALLENGE_6_BRIEF.md, docs/PRD.md, docs/SCIENCE.md, docs/AI.md, PLAN.md K-2, C-2, AG-8b.
- K-2: Vercel Cron in vercel.json (daily, production) calling GET /api/health.
- C-2: for every constant in lib/core/constants.ts marked verified:false, check the cited source; set verified:true with the exact citation, or list it under "Assumptions" in the README. CO₂ factors that get verified switch co2Mode to 'number'.
- AG-8b: run `npm run eval:ai` (model gemini-3.5-flash-lite; Gemini free tier is ~20 requests/day, so run it once). If the example family times out at 7 s, raise the budget to 12 s in runGemini (route maxDuration is 30) and update docs/AI.md; record results in AI.md §6.
- Alignment: map each requirement in CHALLENGE_6_BRIEF.md to the feature and file that meets it (a table for the README). Fix any requirement that is only partly met.
Done when: cron listed in Vercel after deploy; no silent unverified constant; eval results logged; the requirement table is complete with no gaps.
```

## F5: README (last, AG-16)

```
Read PLAN.md AG-16 and docs/SUBMISSION.md. Rewrite the root README.md for judges who spend 2 minutes:
1. Title, one-line pitch, live link https://hawa-hisaab.vercel.app, and a screenshot of two family members getting different advice.
2. The problem and who it helps (from CHALLENGE_6_BRIEF.md), then the requirement → feature table from F4.
3. "How it scores": one short section each for Code Quality, Security, Efficiency, Testing, Accessibility, Problem Alignment, with evidence (lint 0/0, typecheck strict, test counts and coverage, E2E + axe, Lighthouse scores, RLS check, SECURITY.md link).
4. Architecture (one diagram or list: Next.js on Vercel bom1, Supabase with RLS, CPCB + Open-Meteo, Gemini with rules fallback) and the AI prompt flow (input → schema → validator → retry → fallback).
5. Quickstart in one copy-paste block (Node 24, npm, .env.example, Supabase SQL + anonymous sign-ins); Gemini and data.gov.in keys optional.
6. Assumptions and limits, data sources and licences, "not medical advice".
Add an MIT LICENSE.
Done when: a fresh clone following the quickstart reaches Today with the example family; every claim in "How it scores" links to a file or a command.
```

---

## Short manual test (you, 10 minutes, on the live site, incognito)

1. Phone and laptop: Welcome → Get started → Use my location (allow) → Use an example family → Use a default home → Finish.
2. Today: air number and source badge, four members, indoor card, forecast. Switch EN/हिं and dark mode.
3. Family: tap a member → Budget: switch commute to metro → number drops → Apply to my routine → reload, still metro.
4. Home: each room has its own tip. Ask: one question about today's air.
5. Settings → Delete my data → back on Welcome with "Your data was deleted."
Anything wrong: note the page and step, paste it to Antigravity.
