# v0.dev prompts: HawaHisaab frontend (plan v10)

How to use:
1. Open **one** v0 chat and paste the prompts **in order** (V0-0 first). Each builds on the previous one. V0-1, V0-2 and V0-3 can run in parallel chats once V0-0 is done, if you paste V0-0's output files into each.
2. After V0-0, check the `/design` page against [DESIGN.md](../DESIGN.md) before continuing. Fix drift right away ("use the tokens from V0-0").
3. Bring each screen into the repo root with the command v0 shows: `npx shadcn@<pinned> add "<v0 url>" --yes`. Use `--overwrite` only on the very first add; commit before every later add and check `git diff`, so a re-add never silently reverts Antigravity's edits. Antigravity wires the screens to the real API (AG-12a, AG-12b).
4. v0 uses **mock data only**. Keep every mock in `lib/mock.ts`, typed with `lib/types.ts` (the types in V0-2 below), so wiring is a swap, not a rewrite. AG-5's `lib/core/schemas.ts` produces the same types; AG-12a switches the imports.
5. Every screen has a `?state=` switch (for example `/today?state=ai-busy`) that renders each state in the "Screens & states" table of [PLAN.md](../PLAN.md), in English and Hindi (`&lang=hi`). This is how the states get reviewed before the API exists.
6. There is **no demo mode**. Every household is real and saved. "Use an example family" only fills the onboarding form.
7. Optional: animated pieces (number morph, tabs) can come from 21st.dev: `npx shadcn@<pinned> add "https://21st.dev/r/<component>"`, restyled with the V0-0 tokens.

---

## V0-0: Design system, i18n helper and core components

```
Build the design system and core components for "HawaHisaab" (हवा हिसाब), a Next.js App Router + TypeScript (strict) + Tailwind v4 + shadcn/ui app. Use the `motion` package for animation and lucide-react for every icon. Mobile first from 320 px, with layouts at 640 px and 1024 px; light and dark themes follow the system setting.

Concept: "the sky clears when you act". A full-bleed animated sky gradient reflects today's air-quality band. The AQI hero sits directly on the sky; below it ONE solid surface sheet carries the sections, separated by headings and spacing (no stack of glass cards). Cards appear only where the card itself is tapped (member move rows, the indoor card, room cards).

TOKENS (Tailwind v4 @theme, OKLCH):
--color-ink oklch(0.21 0.03 260); --color-paper oklch(0.99 0.005 200); --color-night oklch(0.17 0.03 260);
--color-clean oklch(0.72 0.12 185); --color-clean-deep oklch(0.52 0.10 190); --color-breath oklch(0.88 0.08 165);
--color-ember oklch(0.70 0.17 50); --color-good-delta oklch(0.55 0.13 155); --radius-card 1.25rem; --radius-sheet 1.75rem.

AQI BANDS (type Band = 'good'|'satisfactory'|'moderate'|'poor'|'very_poor'|'severe'). Fill / text-on-fill / lucide icon:
good #16A34A/white/Leaf, satisfactory #84CC16/#1A2E05/Smile, moderate #FACC15/#422006/Meh, poor #F97316/#431407/Frown, very_poor #DC2626/white/TriangleAlert, severe #991B1B/white/OctagonAlert.
Labels: Good, Satisfactory, Moderate, Poor, Very Poor, Severe (Hindi: अच्छा, संतोषजनक, मध्यम, खराब, बहुत खराब, गंभीर). ALWAYS show label text + icon with the colour, never colour alone. No emoji for bands.

SKY GRADIENTS per band (top→bottom): good #7DD3FC→#A7F3D0→#F0FDFA; satisfactory #BAE6FD→#D9F99D→#F7FEE7; moderate #FDE68A→#FEF3C7→#F5F5F4; poor #FDBA74→#FED7AA→#E7E5E4; very_poor #FCA5A5→#D6D3D1→#A8A29E; severe #9F1239→#78716C→#44403C. Dark theme: same hues at about 30% lightness. Text placed on the sky uses ink on good…very_poor and white on severe in light theme, white in dark theme, and must reach 4.5:1 against the sky's top colour.

FONTS via next/font: Plus Jakarta Sans (Latin; numerals weight 800, tabular-nums). Noto Sans Devanagari is loaded only when Hindi is active. Digits are ASCII (0–9) in both languages.

I18N: create lib/i18n.ts with a tiny t(key, vars?) helper, a LanguageProvider (lang 'en'|'hi', sets <html lang>) and messages/en.json + messages/hi.json. Every visible string in every screen goes through t(). This is the only i18n helper in the app; later prompts reuse it.

COMPONENTS in components/hh/ (each a small file, typed props, no business logic):
1. SkyGradient({ band, improvement /*0..1*/ }): fixed full-bleed background, slow 30 s drifting gradient, 1.2 s cross-fade when band changes; improvement shifts it toward the next cleaner band.
2. SmogParticles({ pm25 }): aria-hidden canvas of soft drifting dots, density ∝ pm25 (max 120), paused when the tab is hidden.
3. SurfaceSheet + Section({ title, action? }): the one solid sheet (bg-paper dark:bg-night, rounded top corners --radius-sheet, shadow) and its headed sections.
4. AqiHero({ aqi, band, label, source, weather, updatedAt }): sits on the sky; big count-up number (600 ms), band pill with icon, the label "24-hour AQI · CPCB", SourceBadge, WeatherLine and "Updated 3:05 pm".
5. SourceBadge({ kind:'cpcb_station'|'model_estimate', name, distanceKm, observedAt, stale }): e.g. "CPCB · Anand Vihar · 3.2 km · 3:00 pm", an amber "3 h old" when stale, or a "Model estimate · Open-Meteo" pill; tap opens a sheet explaining the source.
6. WeatherLine({ weather }): "24°C · humidity 60% · wind 8 km/h NW · Open-Meteo" with lucide Thermometer/Droplets/Wind icons; renders nothing when weather is null.
7. BreathRing({ value, mode:'cigarettes'|'who', max, label, avatar, size }): SVG ring filling to value/max; centre shows the value with 1 decimal and "cigarettes today" (mode 'cigarettes') or "× WHO daily guideline" (mode 'who'); always an "estimate" label; tap opens EstimateSheet; idle "breathing" animation (8 s loop, scale 1→1.03 + soft glow). Never use the ember colour on the ring.
8. HourStrip({ points:{time,pm25,band}[], windows:{start,end,leastBad}[], now }): 24–48 bars coloured by band, labelled "Hourly PM2.5 forecast · model", current bar marked "now", bars grow in with a stagger; clean windows highlighted with a mint glow and a "Cleanest 2–4 pm" chip; includes a visually-hidden <table> equivalent.
9. ImpactChip({ impact }) where impact = { deltaCig, deltaPct, deltaUg, exposureQuantified, co2Mode:'number'|'qualitative'|'none', deltaCo2g, co2Direction:'lower'|'higher'|null }: e.g. "−1.8 cigarettes · −32%" with a lucide Cigarette icon in good-delta green, worse values in ember; co2Mode 'number' adds "−420 g CO₂"; 'qualitative' adds "lower CO₂ (estimate)" / "कम CO₂ (अनुमान)" or "higher CO₂ (estimate)" / "ज़्यादा CO₂ (अनुमान)"; 'none' adds nothing; exposureQuantified false shows "not quantified" in grey.
10. PlanStatusChip({ generatedBy, fallbackReason, aiAvailable, generatedAt, aqiAtGeneration, pending, onRetry }): for a rules plan a neutral chip "Quick plan (no AI)" / "त्वरित योजना (बिना AI)" with the reason in a tooltip (never the word "Offline"); a "Retry with AI" button only when aiAvailable and fallbackReason is timeout, upstream or invalid_output (disabled while pending); for limit, cap and upstream_busy the text "AI is busy, try later" and no button; for unavailable and safety the chip only; for a cached plan "written 9:40 am for AQI 312".
11. LangToggle: EN / हिं segmented control.
12. EstimateSheet: "How we estimate" sheet (formulas and sources as plain text sections).

DEVICE FRIENDLY: touch targets ≥ 44 × 44 px with ≥ 8 px spacing; safe-area insets (env(safe-area-inset-*)) with viewport-fit=cover so notched phones never clip the tab bar; no horizontal scroll at 320 px; zoom to 200% without loss.

ACCESSIBILITY: text contrast ≥ 4.5:1, visible focus rings in --color-clean-deep (outline-2 outline-offset-2), and @media (prefers-reduced-motion: reduce) disables drift, particles, breathing, count-ups and stagger (opacity fades ≤ 150 ms only).

Create a /design review page showing every component in all 6 bands, light and dark, en and hi, using mock data in lib/mock.ts. (This page is for review only and is deleted before the first deploy.)
```

## V0-1: Welcome + onboarding

```
Using the HawaHisaab design system and t() helper from V0-0, build:

1. app/page.tsx (Welcome): SkyGradient with a neutral 'satisfactory' sky (never ask for location on page load), the headline "How much is today's air costing your family?" (Hindi: "आज की हवा आपके परिवार को कितनी महँगी पड़ रही है?"), a one-line subline, a primary button "Get started" → /onboarding, and LangToggle top-right. No demo button.

2. app/onboarding/ with a 3-step wizard (progress dots, animated slide between steps, Back/Next, step state in a single useReducer, all fields typed, one step per surface sheet):
 - Step 1 Location: a "Use my location" button. Only when tapped, call navigator.geolocation.getCurrentPosition with { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 }; round lat/lon to 2 decimals on the device; show a spinner while waiting. Permission denied or the 8 s timeout → move focus to the city search with the hint "Search your city". Outside India (lat 6–38, lon 68–98) → "HawaHisaab works in India only". Below it, a searchable combobox "Search your city" fed by a mock of GET /api/places?q= (send only after 2+ characters, debounce 300 ms, max 64 characters); no results → "No matching places in India". Show the chosen place label.
 - Step 2 Family: a secondary button "Use an example family" that fills the form with Riya 👩 (18–59, auto commute 08:30 for 45 min, office), Aarav 🧒 (5–12, school, plays outside 17:00 for 60 min), Dadi 👵 (60+, asthma/COPD, walk 06:30 for 40 min, home) and Kabir 🏏 (13–17, cricket 16:00 for 90 min, school); everything stays editable. Add 1–8 members as cards. Fields: nickname (1–30 chars), emoji avatar picker, age group (0–4, 5–12, 13–17, 18–59, 60+), health flags (asthma/COPD, heart, pregnancy; optional), commute (mode: none/walk/cycle/auto/two-wheeler/bus/car with open windows/car with AC/metro; start time; minutes 0–240; km), outdoor activity (none/walk/play/sports/outdoor yoga; start time; minutes 0–300), daytime place (home/office/school). A filled card collapses to a summary.
 - Step 3 Home: a "Use a default home" link; rooms list (name, type bedroom/living/kitchen/study/other, size preset Small 10 m² / Medium 14 m² / Large 20 m² / custom 3–200, purifier none/small/medium/large, window habit mostly closed/open in the morning/open often), cooking fuel (LPG/PNG, induction, biomass, kerosene), indoor sources checkboxes (incense, mosquito coil, smoking). "Finish" saves.
 Save button: pending + disabled while saving, then navigate to /today. If the sign-in is rate limited, show "Too many sign-ins from your network. Try again in a few minutes." with a Retry button; on any save error keep the form filled and show the error inline.
Every input has a visible label, helper text and accessible error messages (aria-describedby); sensible inputmode/autocomplete. Works at 320 px. Keep data in mock state; expose onComplete(draft: HouseholdDraft) typed in lib/types.ts (see V0-2). ?state= values: location-loading, location-denied, outside-india, search-empty, saving, save-rate-limited, save-error.
```

## V0-2: Today

```
Build app/(app)/today/page.tsx inside an app shell: a bottom tab bar on mobile (Today, Family, Home, Ask with lucide icons; padded for the safe area) and a left rail on ≥ 1024 px; a gear button → Settings. Show only tabs whose pages exist. Header: place label, a Share button (lucide Share2, calls onShare()), LangToggle.

Today, top to bottom (one column on mobile; at ≥ 1024 px the hero is on the left and the sheet on the right):
1. AqiHero on the sky (label "24-hour AQI · CPCB", SourceBadge with station + distance, WeatherLine, "Updated HH:MM"). The sky follows the AQI band only.
2. SurfaceSheet section "Moves for each member", with PlanStatusChip in the section header: one tappable row per member (avatar, that member's top 'do' item = the first 'do' item in their earliest upcoming slot, or after the evening slot their first 'do' item of the day; ImpactChip). This is the side-by-side view of different advice for different people.
3. FamilyRings: a BreathRing per member (size 88, stagger in), tap → /budget/[memberId]; under each ring that member's best single move and its saving.
4. HourStrip section.
5. Indoor card (tappable → /home): bedroom (or the first room) "safe in ~20 min" + "Ventilate now? No: outside air is dirtier", from mock data.
6. "See full plan" → /family. Footer note: "Estimates, not medical advice · How we estimate" → EstimateSheet.

States (?state=): loading (hero skeleton; moves skeleton "Writing today's plan for Riya, Aarav…"; the hero appears before the plan), stale (amber "3 h old"), model-estimate, weather-missing (no weather line), no-air-data (full-width "Air data is unavailable right now" + Retry + last known value with time; neutral sky; rings show "—", never 0), quick-plan-timeout (chip + Retry), ai-busy, ai-unavailable, cached-plan ("written 9:40 am for AQI 312"), rate-limited ("Too many requests from your network, try again in N min", N from retryAfter). Use mock data typed as AirResponse and PlanResponse.

// lib/types.ts (the API contract; AG-5's lib/core/schemas.ts produces the same types)
export type Band = 'good'|'satisfactory'|'moderate'|'poor'|'very_poor'|'severe';
export type Lang = 'en'|'hi';
export type FallbackReason = 'timeout'|'upstream'|'upstream_busy'|'unavailable'|'invalid_output'|'safety'|'limit'|'cap';
export interface SourceInfo { kind:'cpcb_station'|'model_estimate'; name:string; distanceKm:number|null; observedAt:string; stale:boolean }
export interface Weather { tempC:number; humidityPct:number; windKmh:number; windDirDeg:number; precipMm:number; code:number; isDay:boolean; observedAt:string }
export interface AirResponse { location:{lat:number;lon:number;label:string}; now:{aqi:number|null;band:Band;dominant:string|null;pm25:number|null;source:SourceInfo}; outlook:{time:string;pm25:number;band:Band}[]; cleanWindows:{start:string;end:string;meanPm25:number;leastBad:boolean}[]; weather:Weather|null; updatedAt:string }
export interface Impact { deltaCig:number|null; deltaPct:number|null; deltaUg:number|null; exposureQuantified:boolean; co2Mode:'number'|'qualitative'|'none'; deltaCo2g:number|null; co2Direction:'lower'|'higher'|null }
export interface PlanItem { actionId:string; kind:'do'|'avoid'; text:string; why:string; impact:Impact; when?:{start:string;end:string} }
export interface PlanResponse { planId:string|null; generatedBy:'gemini'|'rules'; model:string|null; generatedAt:string; fallbackReason:FallbackReason|null; aiAvailable:boolean; cached:boolean; air:{band:Band;aqi:number|null}; headline:string; members:{memberId:string; summary:string; budget:{cigToday:number;ugToday:number;twa:number}; slots:{slot:'morning'|'afternoon'|'evening'; items:PlanItem[]}[]}[]; household:{actionId:string;text:string;why:string;impact:Impact}[] }
export interface MemberDraft { nickname:string; avatar:string; ageGroup:'0_4'|'5_12'|'13_17'|'18_59'|'60_plus'; conditions:('asthma_copd'|'heart'|'pregnancy')[]; commuteMode:'none'|'walk'|'cycle'|'auto'|'two_wheeler'|'bus'|'car_open'|'car_ac'|'metro'; commuteStart:string|null; commuteMinutes:number|null; commuteKm:number|null; activity:'none'|'walk'|'play'|'sports'|'yoga_outdoor'; activityStart:string|null; activityMinutes:number|null; daytimeIndoors:'home'|'office'|'school' }
export interface RoomDraft { name:string; kind:'bedroom'|'living'|'kitchen'|'study'|'other'; areaM2:number; heightM:number; purifierCadr:number|null; windowHabit:'mostly_closed'|'open_morning'|'open_often' }
export interface HouseholdDraft { name:string; lat:number; lon:number; placeLabel:string; lang:Lang; cookingFuel:'lpg_png'|'induction'|'biomass'|'kerosene'; indoorSources:('incense'|'mosquito_coil'|'smoking')[]; members:MemberDraft[]; rooms:RoomDraft[] }
export interface Problem { type:string; title:string; status:number; detail:string; code:string; fix:string; retryAfter?:number; issues?:{path:string;message:string}[]; requestId:string }
```

## V0-3: Family plan + Budget / What-If

```
1. app/(app)/family/page.tsx: member avatar chips as tabs (Radix Tabs). For the selected member: summary line, then PlanTimeline: Morning, Afternoon, Evening stacked below 640 px with the current slot expanded, side by side at ≥ 1024 px. Each item: a lucide CircleCheck (do) or CircleX (avoid) icon with the word, text, optional time-range chip, ImpactChip; expandable "Why?" (one sentence) and a "Try it" link to /budget/[memberId]?preset=<actionId>. PlanStatusChip at the top. Under the members: "For the whole home" list of household tips. Items stagger in on load. ?state= values: loading, quick-plan, ai-busy.

2. app/(app)/budget/[memberId]/page.tsx:
 - Header with avatar (shared layoutId with the Today ring) and nickname.
 - Large BreathRing (size 200) + "≈ 2,340 µg PM2.5 inhaled today (estimate)".
 - Day timeline: a horizontal 24 h bar split into blocks (sleep, home, commute, office/school, outdoor) coloured by exposure, with labels; tap a block for its details.
 - WhatIfPanel: segmented control for commute mode (Auto, Bus, Metro, Car AC, Walk); a "Move outdoor time to the cleanest window" switch; an "N95 mask on commute" switch; purifier switches per room; "Keep windows closed in the worst hours" switch. Use a placeholder simulate(base, choices) in lib/simulate-mock.ts returning { cig, ug, deltaCig, deltaPct, impact }; it is replaced by lib/core later.
 - A sticky result bar: "Today: 6.1 → 4.2 cigarettes (−31%)" with an animated number morph, announced via aria-live="polite". When the result improves, raise SkyGradient's improvement prop so the sky visibly clears a little.
 - "Apply to my routine" primary button (calls onApply(choices); it saves to the household).
Respect prefers-reduced-motion everywhere.
```

## V0-4: Home (Room Coach), Ask, Settings

```
Using the same t() helper from lib/i18n.ts (do not create another one), build:

1. app/(app)/home/page.tsx: grid of RoomCards (1 column on mobile, 2 at ≥ 640 px, 3 at ≥ 1024 px). Each shows room name + type icon, "Indoor PM2.5 ≈ 84 µg/m³ (estimate)" with a band pill, a circular countdown "Purifier: safe in ~20 min", a "Ventilate now?" Yes/No row with a reason ("Outside air is dirtier than inside right now"), best ventilation hour, a short explanation paragraph and up to 3 tips with ImpactChips. Unreachable rooms say "With windows shut and no purifier, this room won't reach safe levels today." No rooms → empty state "Add a room to get indoor advice" + button. Below: "Around the house" tips (cooking exhaust, wet mopping, skip incense) marked "not quantified". PlanStatusChip for the explanations. ?state= values: loading, empty, unreachable, quick-plan.

2. app/(app)/ask/page.tsx: chat UI. Suggested-question chips ("Can Aarav play outside at 5 pm?", "Best time for Dadi's walk?", "Should I open the windows now?"). Messages render as plain text (no HTML). While the AI works, show a typing indicator and a subtle tool-activity line ("Checking the 24-hour outlook…"). Answers about current air show a small SourceBadge footnote. Input with a 1,000-character counter; Enter to send, Shift+Enter for a newline; fully keyboard accessible; the message list is an aria-live log. Off-topic or diagnosis questions get a calm fixed reply (diagnosis adds "please see a doctor") plus chips. When AI is unavailable, show "AI is unavailable right now" with today's summary from the plan. ?state= values: typing, refusal-offtopic, refusal-diagnosis, ai-unavailable, tool-limit.

3. app/(app)/settings/page.tsx: language toggle; edit family; edit home; "Update location" (the same location flow as onboarding step 1); "How we estimate" (EstimateSheet: CPCB NAQI, Berkeley Earth 22 µg/m³ ≈ 1 cigarette, Goel & Gurjar 2015 transport factors, EPA breathing rates, indoor mass-balance model); "Sources & licences"; a danger zone "Delete my data" with a confirm dialog (button pending while deleting; on error the dialog stays open with the message; on success sign out → Welcome with the toast "Your data was deleted"). ?state= values: deleting, delete-error.

Add English and Hindi strings for all new visible text to messages/en.json and messages/hi.json.
```

## V0-5: Fixes from the first preview review (28 Nov)

Found by opening the v0 preview (commit ee0a65d) and checking it against V0-1 to V0-4. Paste as one message.

```
Fix these in the existing app. Keep mock data, lib/types.ts and the t() helper in lib/i18n.ts; add en + hi strings for any new text.

1. Name: the app is "HawaHisaab" (with a w), not "HavaHisaab". Rename it everywhere: headers, <title>/metadata, app/manifest.ts, i18n strings. Hindi stays "हवा हिसाब".

2. Today scrolls sideways on phones: at 320 px the page is 620 px wide. The HourStrip's bar row has min-w-[540px] inside an overflow-x-auto box, but the sheet wrapper is a grid item with min-width:auto, so it grows to 540 px. Add min-w-0 to the sheet wrapper and grid-cols-1 to the mobile grid so only the HourStrip scrolls. Check document.documentElement.scrollWidth === 320 at 320 px on every page.

3. Today's EN/हिं toggle can't be tapped or seen: it sits under the fixed .sky-surface layer (elementFromPoint at the button returns .sky-surface). Put LangToggle above the sky (it works when clicked from code), and make each toggle button at least 44 × 44 px (now 48 × 36).

4. Today "Moves for each member": the advice text is cut off with an ellipsis ("Take a lowe…") because the ImpactChips take the row. Never truncate advice: let the text wrap and put the chips on their own line under it.

5. City search (onboarding step 1 and Settings → Update location):
 - It shows "No matching places in India" while the request is still running. Show "Searching…" until the response arrives; show no-results only for an empty response.
 - The results list is see-through: the Back button's text shows through it. Give the listbox a solid background and a z-index above the step footer.
 - The combobox's accessible name is its placeholder. Link the visible "Search your city" label to the input (htmlFor/id).
 - The mock /api/places returns { places: string[] }. Our contract is { places: { name: string, admin1: string | null, lat: number, lon: number }[] } (at most 10). Change the mock route and the combobox to that shape, show "name, admin1", and fill HouseholdDraft.lat, lon and placeLabel from the chosen place. Keep the route a mock; the real one is built separately.

6. Family page is missing parts of the spec: member avatar chips as tabs (Radix Tabs) showing one member at a time; each item gets a lucide CircleCheck "Do" or CircleX "Avoid" icon with the word, an expandable "Why?" (one sentence) and a "Try it" link to /budget/[memberId]?preset=<actionId>; under the members a "For the whole home" list of household tips. Remove the "SEE FULL PLAN" eyebrow at the top.

7. Budget page is missing its main feature, the What-If:
 - The route must be /budget/[memberId] using the member's id, not a nickname slug (/budget/riya breaks for Hindi names and duplicates).
 - Large BreathRing (size 200) + "≈ 2,340 µg PM2.5 inhaled today (estimate)".
 - Day timeline: a horizontal 24 h bar split into blocks (sleep, home, commute, office/school, outdoor) coloured by exposure; tap a block for details.
 - WhatIfPanel: commute mode segmented control (Auto, Bus, Metro, Car AC, Walk); switches for "Move outdoor time to the cleanest window", "N95 mask on commute", a purifier per room, "Keep windows closed in the worst hours". Use simulate(base, choices) from lib/simulate-mock.ts returning { cig, ug, deltaCig, deltaPct, impact }.
 - Sticky result bar "Today: 6.1 → 4.2 cigarettes (−31%)" with a number morph, aria-live="polite"; when the result improves, raise SkyGradient's improvement prop so the sky clears a little.
 - "Apply to my routine" primary button (calls onApply(choices)).
 - Respect prefers-reduced-motion.

8. Make the mock data consistent, so the screens tell the truth:
 - AQI 312 is "Very Poor", not "Poor". Derive the band from the value with the CPCB AQI breakpoints: 0–50 Good, 51–100 Satisfactory, 101–200 Moderate, 201–300 Poor, 301–400 Very Poor, 401–500 Severe.
 - HourStrip: derive each hour's band from its PM2.5 with the CPCB 24-h PM2.5 breakpoints (0–30, 31–60, 61–90, 91–120, 121–250, >250 µg/m³). Use values that fit an AQI of 312 (mostly 120–220 µg/m³), and make "Cleanest" the lowest 2-hour window in the data.
 - Give each member different actions and different impacts (now every chip says −0.7 cigarettes · −18%).
 - Set impact.co2Mode = 'none' for actions with no CO₂ effect (indoor play, indoor walk, mask, purifier); only commute switches get 'qualitative'. ImpactChip must show no CO₂ text when co2Mode is 'none'.
 - Each room on Home gets its own values (Bedroom and Living room are identical now).

9. Settings:
 - Danger zone text: "Permanently delete your household from HawaHisaab." (the data lives on our server, not only on this device).
 - Sources & licences: add "Forecast, weather and place search: Open-Meteo (CC BY 4.0)" and "Air data: CPCB via data.gov.in (GODL-India)".

10. Accessibility: onboarding's collapsed member-card buttons have no accessible name; name them "Edit Riya", and the delete buttons "Remove Riya" (with the member's nickname). The FamilyRings links on Today and the member links on Family have no name; name them "Riya's air budget".

When done, re-run the 320 px check (item 2) on every page and list what you changed.
```
