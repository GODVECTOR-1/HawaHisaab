# PRD: HawaHisaab

| | |
|---|---|
| Status | v2, 28 Nov 2026 (aligned with plan v10: live only, no demo mode) |
| Challenge | PromptWars Virtual, Challenge 6: Urban Air Quality Assistant |
| Related | [RESEARCH.md](RESEARCH.md) · [TRD.md](TRD.md) · [DESIGN.md](DESIGN.md) · [SCIENCE.md](SCIENCE.md) · [PLAN.md](PLAN.md) |

## 1. Problem

Every winter, Indian cities (Delhi, Noida, Kolkata, Mumbai, Lucknow, Patna…) sit in "Poor" to "Severe" air for weeks. Families see an AQI number but not what it means for *their* day:
- Should my 7-year-old play outside after school, or at 3 pm instead of 5 pm?
- Is Dadi's morning walk doing more harm than good this week?
- Is the auto commute worth switching to the metro?
- My purifier is on. Is the bedroom actually clean, and for how long?

Existing apps report the air. Few say *what to do*; none put a number on what each choice changes for each person.

## 2. Goal

A GenAI assistant that helps **families and communities** navigate winter smog by:
1. Suggesting **low-emission daily routines**
2. Giving **indoor air-quality** actions
3. Offering **sustainable alternatives**

All of these are **tailored to location and lifestyle**, with a **clear, quantified impact** for each choice. (This mirrors the official problem statement word for word, so evaluators can see the alignment.)

### Success criteria (for judging)
- Problem-statement alignment: every one of the 3 areas is a visible, first-class feature.
- Platform code assessment: strong signals for code quality, security, efficiency, testing and accessibility (see TRD §9).
- Prototype evaluation: an evaluator opens the link on any device, shares their location (or searches a city), taps **"Use an example family"**, and sees a full live plan in under a minute, even if the Gemini key has expired.

### Non-goals
Station maps of all of India · GRAP enforcement · government dashboards · ML forecasting · SMS/email alerts · native mobile apps · medical diagnosis · a demo mode with fake data.

## 3. Users & personas

Household-first: one anonymous sign-in holds one **household** with several **members**.

| Persona | Age group | Sensitivity | Key question |
|---|---|---|---|
| **Riya, 34**, IT professional, Noida | adult | none | Commute: auto vs metro? When to run? |
| **Aarav, 7**, Riya's son | child | high (age) | Can I play outside today, and when? |
| **Dadi, 68**, Riya's mother-in-law, mild asthma | senior | very high | Morning walk or not? Which room is safest? |
| **Kabir, 16**, cousin, cricket after school | teen | medium | Is practice OK? |
| **Community lead** (RWA secretary) | — | — | Shares the family plan text with neighbours (text share) |

The same four people are the **example family** that onboarding can fill in. Sensitivity weights and thresholds live in [SCIENCE.md](SCIENCE.md) §5.

## 4. Features & priorities

P0 = must ship for the submission · P1 = ship if time allows · P2 = later · P3 = deferred (TODOS.md).

### F1. Live start, no signup (P0)
- Welcome → **Get started**; no forced signup. Saving onboarding uses **Supabase anonymous sign-in** behind the scenes.
- No demo mode: every household is real, saved and on the person's own location. Data is live: CPCB AQI, Open-Meteo forecast and weather.
- Onboarding in 3 steps: **Location → Family → Home** (language toggle always in the header).
  - Location: "Use my location" (browser geolocation, asked only when tapped, rounded to 0.01° on the device) or search a city. Must work **anywhere in India**; outside India says so. Denied or 8 s timeout → city search.
  - Family: add 1–8 members: nickname (not real name), age group, health flags (asthma/COPD, heart, pregnancy, none), typical day (commute mode + time + minutes, outdoor activity + time + minutes, school/office/home). **"Use an example family"** fills the form with Riya, Aarav, Dadi and Kabir; everything stays editable.
  - Home: rooms (name, size preset or m², purifier none/small/medium/large, window habit), cooking fuel, indoor sources (incense, mosquito coil, smoking); "Use a default home".
- Saving is one atomic call; a double tap never makes two households.

**Acceptance:** a first-time person reaches the Today screen with live data in 3 steps; with the example family it takes under a minute.

### F2. Air Now + weather (P0)
- Nearest CPCB station within 50 km: name, **distance**, **AQI (Indian NAQI)** with **band name + colour + icon**, dominant pollutant.
- **Current weather** (temperature, humidity, wind) from Open-Meteo next to the AQI.
- **Source + observed time + "Updated HH:MM"** always visible; Today refreshes when the tab regains focus and every 15 min while open.
- If CPCB is unreachable, stale (> 3 h) or > 50 km away: show the Open-Meteo estimate with a clear "Model estimate" badge.

**Acceptance:** shown values equal the API values. The band always shows a text label. The source/timestamp badge is never absent. A weather failure only hides the weather line.

### F3. Hourly Outlook & Clean-Air Windows (P0)
- Next 24–48 h PM2.5 strip, built from the Open-Meteo forecast **scaled to the nearest CPCB reading**, labelled "Hourly PM2.5 forecast · model", with a "now" marker.
- Highlights the 1–2 **cleanest windows** of the daytime (6 am–10 pm), personalised to each member's sensitivity. All times in IST.

**Acceptance:** windows are computed by `lib/core`, not Gemini. The strip is screen-reader accessible (table fallback).

### F4. Breath Budget (P0, signature)
- For each member: today's time-weighted PM2.5 exposure → **cigarette-equivalents** (or "× WHO daily guideline" if the cigarette constant can't be verified) + estimated inhaled PM2.5 (µg), always labelled "estimate".
- Built from their day blocks: sleep/home, commute, outdoor activity, school/office.
- Family rings on Today with each member's best single move beneath; per-member detail with a day timeline coloured by exposure.

**Acceptance:** numbers match `lib/core` unit-test fixtures. A sheet explains the 22 µg/m³ ≈ 1 cigarette rule with its source.

### F5. What-If Simulator (P0, signature)
- On a member's Breath Budget: commute mode, outdoor activity time (snap to clean window), N95 on commute, purifier on/off per room, windows closed during peak.
- Result updates **instantly in the browser** (`lib/core` runs client-side) with an animated delta, e.g. **"−1.8 cigarettes today (−32%)"**, plus a CO₂ effect for commute changes (a number only when the factor is verified, otherwise "lower/higher CO₂ (estimate)"). The sky clears a little when the result improves.
- "Apply to my routine" saves the choice to the member profile.

**Acceptance:** < 50 ms recompute. Delta announced via `aria-live`.

### F6. Family Air Plan (P0, GenAI)
- Gemini writes each member's **morning / afternoon / evening** plan: what to do, what to avoid, when, and *why*. It picks only from a catalog of actions whose impacts `lib/core` already computed.
- Each recommendation shows its computed impact chip, so the reason and the number sit side by side. Today shows each member's top move side by side.
- Covers all three brief areas: low-emission routine, indoor actions, sustainable alternatives. English or Hindi.
- **Fallback:** if Gemini fails, a deterministic template plan renders with a neutral **"Quick plan (no AI)"** chip; Retry with AI appears only when retrying can help.

**Acceptance:** two members in the same household get different plans. Every action id exists in the catalog. No number in the AI text contradicts the UI.

### F7. Indoor Room Coach (P0)
- Each room shows: estimated indoor PM2.5 now, band, **minutes-to-safe** with the purifier (or "won't reach safe levels today"), whether to ventilate now and why, the best ventilation hour.
- Gemini adds a short explanation and room-specific tips (cooking exhaust, wet mopping, no incense, seal gaps), using the computed facts. A small indoor card on Today links to it.

**Acceptance:** the model matches SCIENCE.md §4 fixtures. Recommendations name the household's real rooms. No rooms → an empty state.

### F8. Ask HawaHisaab (P0-lite chat)
- Chat with Gemini **function calling** into our own tools: `get_air_now`, `get_outlook`, `simulate_choice`, `get_household`.
- Example: "Can Aarav play cricket at 5 pm?" → it checks the outlook, simulates, and answers with a time suggestion and the impact.
- Scope guard: air-quality and lifestyle only; not medical diagnosis; urgent symptoms → see a doctor.

**Acceptance:** answers about current air cite source + observed time; it refuses off-topic or medical-diagnosis requests politely; when AI is unavailable it says so and shows the Today summary.

### F9. Privacy & data control (P0)
- Nicknames only; health flags optional; location rounded to about 1 km before it leaves the device.
- "Delete my data" removes the household and everything under it (cascade); deleting twice is fine.
- No chat history is stored on the server.

### F10. Device friendly (P0)
- Works the same on phones, tablets and desktops: mobile first from 320 px, layouts at 640 px and 1024 px, 44 px touch targets, safe areas on notched phones, installable to the home screen (web app manifest).

**Acceptance:** the E2E passes at 320 px and 768 px; Lighthouse mobile Perf ≥ 85, A11y ≥ 95, Best Practices ≥ 95.

### F11. Text share (P1) and image share card (P3)
- Share today's headline, each member's top move, air band + AQI, source and the app URL (en/hi) via the native share sheet, else clipboard, else a copy dialog. The image card is deferred.

## 5. Key user stories

1. *As a parent*, I open the app at 7 am and see that Aarav should play between 2 and 4 pm, not at 5 pm, and that this saves him the equivalent of 0.6 cigarettes today.
2. *As a commuter*, I toggle auto → metro and see my budget drop by 30% and my commute CO₂ fall.
3. *As a carer*, I see Dadi's bedroom will reach a safe level 25 min after the purifier starts, so I start it at 9:35 pm.
4. *As an evaluator*, I share my location, tap "Use an example family" and see the whole product with my city's live air in under a minute, even if the AI key is dead.

## 6. Content & tone

- Plain, calm, specific. No fear-mongering. "Better to play at 3 pm today" beats "DANGER".
- Always pair a recommendation with **why** and **impact**.
- Cigarette-equivalents carry a one-tap explainer and source. They're a comparison aid, not a medical claim.

## 7. Release scope summary

| P0 (submission) | P1 | P2 | P3 (TODOS.md) |
|---|---|---|---|
| F1–F10 | F11 text share, Retry with AI | more UI languages, browser reminders at the clean window | weekly trend, image share card, magic-link upgrade, streamed chat, GRAP card, read-aloud, Turnstile, CSP nonces |

## 8. Risks

| Risk | Mitigation |
|---|---|
| data.gov.in resource returns nothing or the key is delayed | Live test is task C-1. Open-Meteo fallback is built in and labelled; city search works without CPCB |
| Gemini key expires or the free quota runs out before judging | Rules fallback ("Quick plan (no AI)"), quota check at K-1 (paid tier if short), shared cache for identical inputs, demo video |
| Location permission denied | City search with the same live data |
| CAMS forecast under-reads Indian smog | Scale to the nearest CPCB reading (SCIENCE §3) |
| Health over-claiming | "Estimate" labels, sources, no diagnosis, conservative constants |
| v0 output drifts from the design system | V0-0 tokens first; `/design` review page; DESIGN.md is the reference |
