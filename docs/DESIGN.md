# DESIGN: HawaHisaab design system & screens (plan v10)

**Concept: "the sky clears when you act."** The background is a living sky gradient that reflects today's air band. A soft smog-particle layer thickens with PM2.5. When the person applies a better choice in the What-If simulator, the sky visibly clears a little. The emotional loop is *see the haze → make a choice → watch it lift*.

Everything is live: the person's own location, live AQI (CPCB), live forecast and weather (Open-Meteo). There is no demo mode; "Use an example family" only fills the onboarding form.

Tools: **v0.dev** builds screens from [prompts/V0_PROMPTS.md](prompts/V0_PROMPTS.md). **21st.dev** can supply animated pieces (number morph, tabs) restyled with these tokens. **UI UX Pro Max** (if installed) can audit palette, typography and UX rules against this doc.

---

## 1. Brand

| | |
|---|---|
| Name | HawaHisaab · हवा हिसाब |
| Voice | Calm, warm, specific. A knowledgeable neighbour, not an alarm siren |
| Logo idea | A breath swirl forming the Devanagari "ह" with a small leaf; works as a 32 px favicon and as the 192/512 px app icon |

## 2. Colour tokens (Tailwind v4 `@theme`, OKLCH)

```css
@theme {
  --color-ink:        oklch(0.21 0.03 260);   /* text on light */
  --color-paper:      oklch(0.99 0.005 200);  /* light surface */
  --color-night:      oklch(0.17 0.03 260);   /* dark surface */
  --color-clean:      oklch(0.72 0.12 185);   /* brand teal: "clean air" */
  --color-clean-deep: oklch(0.52 0.10 190);   /* teal for text/buttons (AA on white) */
  --color-breath:     oklch(0.88 0.08 165);   /* mint highlight */
  --color-ember:      oklch(0.70 0.17 50);    /* deltas that worsen; never on BreathRing */
  --color-good-delta: oklch(0.55 0.13 155);   /* improvements (AA on white) */
  --radius-card: 1.25rem;
  --radius-sheet: 1.75rem;
}
```

### AQI band colours (data only; always paired with a text label and a lucide icon)

| Band | CPCB swatch | UI fill (AA-safe) | Text on fill | Icon (lucide) |
|---|---|---|---|---|
| Good | #00B050 | `#16A34A` | white | `Leaf` |
| Satisfactory | #92D050 | `#84CC16` | `#1A2E05` | `Smile` |
| Moderate | #FFFF00 | `#FACC15` | `#422006` | `Meh` |
| Poor | #FF9900 | `#F97316` | `#431407` | `Frown` |
| Very Poor | #FF0000 | `#DC2626` | white | `TriangleAlert` |
| Severe | #C00000 | `#991B1B` | white | `OctagonAlert` |

Member avatars stay user-chosen emoji; band icons are never emoji.

### Sky gradients by band (light theme; dark theme uses the same hues at ~30% lightness)

| Band | Gradient (top → bottom) | Smog particles | Hero text |
|---|---|---|---|
| Good | `#7DD3FC → #A7F3D0 → #F0FDFA` | none | ink |
| Satisfactory | `#BAE6FD → #D9F99D → #F7FEE7` | very light | ink |
| Moderate | `#FDE68A → #FEF3C7 → #F5F5F4` | light | ink |
| Poor | `#FDBA74 → #FED7AA → #E7E5E4` | medium | ink |
| Very Poor | `#FCA5A5 → #D6D3D1 → #A8A29E` | dense | ink |
| Severe | `#9F1239 → #78716C → #44403C` | very dense | white |

The gradient drifts slowly (`background-position` animation, 30 s loop). Band changes cross-fade over 1.2 s. Hero text on the sky must reach 4.5:1 against the top colour (white in dark theme).

## 3. Typography

- **Plus Jakarta Sans** (Latin) via `next/font`, `display: swap`. **Noto Sans Devanagari** loads only when Hindi is active.
- Big numerals: Plus Jakarta Sans 800, `font-variant-numeric: tabular-nums`. Digits are ASCII (0–9) in both languages.
- Scale: 12 / 14 / 16 (body) / 18 / 22 / 28 / 40 / 64 (hero AQI). Hindi line-height +10%.

## 4. Layout, surfaces, devices

- **One calm sheet, not a stack of cards.** The AQI hero sits directly on the sky. Below it, one solid `SurfaceSheet` (`bg-paper dark:bg-night`, rounded top corners `--radius-sheet`, soft shadow) carries the sections, separated by headings and spacing. Cards appear only where the card itself is tapped: member move rows, the indoor card, room cards.
- 4 px spacing grid; section padding 20 (mobile) / 24 (desktop).
- **Device friendly:** mobile first from 320 px; layouts at 640 px and 1024 px. Bottom tab bar on mobile (Today · Family · Home · Ask, padded for the safe area), left rail at ≥ 1024 px; at ≥ 1024 px the hero sits left and the sheet right. Touch targets ≥ 44 × 44 px with ≥ 8 px spacing; `viewport-fit=cover` + `env(safe-area-inset-*)`; no horizontal scroll at 320 px.
- **Installable:** `app/manifest.ts` (name, short name, 192/512 px icons, theme colour, `display: 'standalone'`), so it can be added to the home screen.
- Only tabs whose pages exist are shown.

## 5. Motion system (`motion`)

| Token | Value | Use |
|---|---|---|
| `fast` | 150 ms ease-out | hover, press |
| `base` | 250 ms spring(stiffness 260, damping 26) | sections, toggles |
| `slow` | 450 ms | page/section entrances |
| `breath` | 8 s loop (4 s in, 4 s out), scale 1 → 1.03 + glow | BreathRing idle |
| stagger | 60 ms | lists, member rings, plan items |

Signature animations:
1. **AQI count-up** from 0 to the value (600 ms) with the band label fading in.
2. **BreathRing**: SVG ring fills to the value; idles with the `breath` loop.
3. **What-If delta**: number morphs, the `ImpactChip` slides in, green for better and ember for worse; **the sky gradient shifts one notch cleaner and particles thin out** when the total improves.
4. **HourStrip**: bars grow in sequence; clean windows pulse a soft mint glow once.
5. **Purifier countdown** on room cards: circular timer for `minutesToSafe`.
6. **Plan reveal**: skeleton → items stagger in, like breathing out.
7. Shared-layout transition: member avatar on Today → header on that member's Budget page (`layoutId`).

**Reduced motion:** with `prefers-reduced-motion: reduce`, disable the drift, particles, breath loop, count-ups and stagger; keep instant state changes and opacity fades ≤ 150 ms. The particle canvas is paused when the tab is hidden and capped at 120 particles. If Lighthouse Perf is short (AG-15), drop in this order: particles → backdrop blur → gradient drift.

## 6. Components

| Component | Notes |
|---|---|
| `SkyGradient` | Fixed full-bleed background; props `band`, `improvement` (0–1 shifts toward the next better band) |
| `SmogParticles` | Canvas; density ∝ PM2.5; `aria-hidden` |
| `SurfaceSheet`, `Section` | The one solid sheet and its headed sections |
| `AqiHero` | On the sky: AQI number, band pill (text + icon), "24-hour AQI · CPCB", `SourceBadge`, `WeatherLine`, "Updated HH:MM" |
| `SourceBadge` | "CPCB · Anand Vihar · 3.2 km · 3:00 pm", amber "3 h old" when stale, or "Model estimate · Open-Meteo"; tap → source sheet |
| `WeatherLine` | "24°C · humidity 60% · wind 8 km/h NW · Open-Meteo"; hidden when weather is unavailable |
| `MemberMoveRow` | Avatar, that member's top `do` item, `ImpactChip`; the side-by-side view of different advice |
| `PlanStatusChip` | "Quick plan (no AI)" / "त्वरित योजना (बिना AI)" with the reason in a tooltip; Retry only for `timeout`/`upstream`/`invalid_output` while AI is available; "AI is busy, try later" for `limit`/`cap`/`upstream_busy`; "written 9:40 am for AQI 312" for a cached plan |
| `BreathRing` | Per member; centre shows cigarettes (1 dp) + "today", or "× WHO daily guideline" if the cigarette constant isn't verified; always labelled "estimate"; tap → `EstimateSheet` |
| `FamilyRings` | Row of rings, each with its best single move and saving beneath |
| `HourStrip` | 24–48 bars coloured by band, "Hourly PM2.5 forecast · model", "now" marker, clean windows; visually-hidden `<table>` fallback |
| `ImpactChip` | `−1.8 cigarettes · −32%` (lucide `Cigarette`), `−420 g CO₂` or "lower CO₂ (estimate)" by `co2Mode`, "not quantified" when `exposureQuantified` is false |
| `PlanTimeline` | Morning / Afternoon / Evening per member; stacks below 640 px with the current slot expanded |
| `WhatIfPanel` | Commute mode, outdoor time → cleanest window, N95, purifier per room, windows at peak; `aria-live` result |
| `RoomCard` | Indoor PM2.5 estimate, band, purifier countdown, "Ventilate now?" with reason; unreachable copy |
| `AskChat` | Suggested chips, typing + tool-activity line, source footnotes, refusal and unavailable states |
| `LangToggle` | EN / हिं, persists to the household |
| `EstimateSheet` | "How we estimate": formulas, constants, sources (SCIENCE.md content) |

## 7. Accessibility checklist (WCAG 2.2 AA)

- [ ] Text contrast ≥ 4.5:1 (≥ 3:1 for ≥ 24 px). Hero text checked against the lightest and darkest sky; all other text sits on the solid sheet
- [ ] Band never conveyed by colour alone: text label + icon everywhere
- [ ] Keyboard: every control reachable; visible focus ring (`outline-2 outline-offset-2 outline-[--color-clean-deep]`); no keyboard traps in sheets/dialogs (Radix handles it)
- [ ] `aria-live="polite"` for What-If results and plan load completion
- [ ] Charts: `HourStrip` and rings have text equivalents
- [ ] Touch targets ≥ 44 × 44 px; spacing ≥ 8 px
- [ ] Forms: labels, `aria-describedby` errors, sensible `inputmode`/`autocomplete`
- [ ] `<html lang>` switches `en`/`hi`; Devanagari font loaded for Hindi
- [ ] Reduced motion respected (see §5)
- [ ] Zoom to 200% without loss; layout works at 320 px and 768 px
- [ ] axe: zero serious/critical violations on every page (Playwright gate)

## 8. Screens & flows

```
Welcome ── Get started ──► Onboarding: 1 Location ─► 2 Family ─► 3 Home ─► save
             (no location        (live location or    ("Use an      ("Use a
              asked on load)      city search)         example       default
                                                       family")      home")
                                                                       │
                                                                       ▼
            ┌────────────────────────── Today ──────────────────────────┐
            │ AqiHero + weather · Moves for each member · FamilyRings    │
            │ · HourStrip · Indoor card · See full plan                  │
            └─┬──────────────┬───────────────┬──────────────┬────────────┘
           Family          Home             Ask          Settings
      (PlanTimeline)   (RoomCards)      (AskChat)   (language, edit family/home,
            │                                        Update location, How we
      Budget/[member]                                estimate, Delete my data)
      (BreathRing + day timeline + WhatIfPanel → Apply to my routine)
```

1. **Welcome:** neutral sky; headline "How much is today's air costing your family?"; primary **Get started**; LangToggle. Never asks for location on load.
2. **Onboarding (3 steps):** progress dots; one step per sheet; animated slide. Location is asked only when the person taps "Use my location" (denied or 8 s timeout → city search; outside India → "India only"). Family offers "Use an example family" (Riya, Aarav, Dadi, Kabir), editable. Home offers "Use a default home". Saving signs in anonymously and creates the household in one call.
3. **Today:** in the order above. Air and weather refresh when the tab regains focus and every 15 min while open.
4. **Family:** member tabs (avatar chips) → PlanTimeline; each item expands to show "why" and a "Try it" link → What-If preset.
5. **Budget/[member]:** BreathRing large; a horizontal day timeline coloured by exposure; WhatIfPanel; sticky result bar "Today: 6.1 → 4.2 cigarettes (−31%)"; **Apply to my routine** saves.
6. **Home:** RoomCards; household tips (cooking, incense…) below; AI explanation per room; empty state when there are no rooms.
7. **Ask:** chat with chips: "Can Aarav play at 5 pm?", "Best time for Dadi's walk?", "Is it OK to open windows now?"
8. **Settings:** language, edit family/home, Update location, How we estimate, Sources & licences, **Delete my data** (confirm dialog).

Every loading, empty, error and partial state is listed in the "Screens & states" table of [PLAN.md](PLAN.md); skeletons are shaped like the final sections, errors say what failed and what is shown instead, never a blank screen.

## Changes after the first build (29 Nov, owner's decisions)

- **Live weather sky on every app page** (`components/hh/WeatherSky.tsx`, CloudSky shader): sunny days show the original CloudSky preset; rain, storm, snow, fog, overcast and night each have their own sky; clear nights add stars and a moon; the AQI band adds smog haze (except sunny days). Preview any look with `?sky=rain|storm|snow|fog|overcast|clear|night`.
- **Lucid glass cards** replace the solid one-sheet surfaces: `.glass` (cards, sheets) and `.glass-soft` (chips, header controls) in `app/globals.css`, with a near-solid fallback where `backdrop-filter` is unsupported. Dialogs stay solid.
- **JellyRadio navigation** (`components/hh/JellyRadio.tsx`) for Today, Family, Home and Ask: a bottom bar on phones, centred in the header from 1024 px. Settings moved to a header button on every size.
- **Dark mode toggle** in the header, saved per device, applied before first paint; the dark theme dims the sky so light text reads on every weather.
