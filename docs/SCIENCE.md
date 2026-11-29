# SCIENCE: the deterministic model behind every number

Everything here lives in `lib/core` as **pure, unit-tested TypeScript**. Gemini never computes any of it. Every constant lives in `lib/core/constants.ts` with `{ value, source, verified }`. Constants marked **VERIFY** must be checked against the cited source (PLAN task C-2) before submission.

> All outputs are **estimates** for comparison and decision-making, not medical advice. The UI labels them as such.

---

## 1. Indian National AQI (CPCB NAQI)

### Breakpoints (µg/m³; CO in mg/m³)

| Band | AQI | PM10 (24h) | PM2.5 (24h) | NO₂ (24h) | O₃ (8h) | CO (8h) | SO₂ (24h) | NH₃ (24h) |
|---|---|---|---|---|---|---|---|---|
| Good | 0–50 | 0–50 | 0–30 | 0–40 | 0–50 | 0–1.0 | 0–40 | 0–200 |
| Satisfactory | 51–100 | 51–100 | 31–60 | 41–80 | 51–100 | 1.1–2.0 | 41–80 | 201–400 |
| Moderate | 101–200 | 101–250 | 61–90 | 81–180 | 101–168 | 2.1–10 | 81–380 | 401–800 |
| Poor | 201–300 | 251–350 | 91–120 | 181–280 | 169–208 | 10.1–17 | 381–800 | 801–1200 |
| Very Poor | 301–400 | 351–430 | 121–250 | 281–400 | 209–748 | 17.1–34 | 801–1600 | 1201–1800 |
| Severe | 401–500 | 430+ | 250+ | 400+ | 748+ | 34+ | 1600+ | 1800+ |

### Algorithm
1. Sub-index for each pollutant *p*: `I = (I_hi − I_lo) / (B_hi − B_lo) × (C − B_lo) + I_lo`.
2. Implementation detail: treat ranges as continuous (`[0,30],[30,60],[60,90]…` ↔ `[0,50],[50,100],[100,200]…`), so a value like 30.5 has no gap. The difference from the published integer ranges is ≤ 1 AQI point.
3. Severe band upper limits for interpolation: **PM2.5 250→380, PM10 430→510** (common open-source CPCB implementations; **VERIFY**). For other pollutants above their Severe lower bound, the sub-index is clamped to 401 unless a verified upper limit is added. Every sub-index is capped at 500.
4. **AQI = max(sub-indices)**. The **dominant pollutant** is the argmax.
5. **Validity rule (CPCB):** compute AQI only if ≥ 3 pollutants are present **and** one of them is PM2.5 or PM10. Otherwise return `aqi: null` and show the PM2.5 band as "PM2.5 only".
6. Averaging: NAQI expects 24 h averages (8 h for CO/O₃). The data.gov.in feed's `avg_value` is a window (24 h) average, and it is a **sub-index**, not a concentration (C-1, AG-7; TRD §4): the AQI is the max of the published sub-indices, and PM2.5 in µg/m³ is the inverse of its sub-index on the same continuous ranges. The Open-Meteo estimate uses trailing 24 h means (8 h for CO and O₃; CO converted from µg/m³ to mg/m³) so both sources give a 24-hour AQI.

Band from AQI: 0–50 Good · 51–100 Satisfactory · 101–200 Moderate · 201–300 Poor · 301–400 Very Poor · 401–500 Severe.

**Test fixtures (must pass):** PM2.5 = 45 → sub-index 75 (Satisfactory). PM2.5 = 180 → 300 + (60/130)×100 ≈ 346 (Very Poor). PM10 = 300, PM2.5 = 100, NO₂ = 50 → AQI = max(250, 233, 62) = 250 (Poor), dominant PM10. Only PM2.5 + NO₂ → `aqi: null`.

---

## 2. Exposure model (Breath Budget)

A member's day is a list of **blocks**: `{ start, end, place, activity }` in IST.

| Place (microenvironment) | Factor × ambient PM2.5 | Source |
|---|---|---|
| Outdoors, park / ground | 1.0 | definition |
| Walking / cycling by road | 1.2 | assumption: Shiva et al. 2021 found walking ≈ rickshaw-level in Delhi |
| Auto / e-rickshaw | 1.3 | Goel & Gurjar 2015 (+30% vs off-road); Apte et al. 2011 found 1.5× |
| Two-wheeler | 1.3 | assumption (open, on-road like auto) |
| Bus (AC or open) | 1.2 | Goel & Gurjar 2015 |
| Car, windows open | 1.2 | Goel & Gurjar 2015 |
| Car, AC / recirculation | 0.5 | Goel & Gurjar 2015 (−50%) |
| Metro | 0.8 | Goel & Gurjar 2015 (−20%) |
| Office / school indoors | 0.7 | assumption: typical I/O ratio 0.5–0.8 for closed, unfiltered buildings, **VERIFY** |
| Home, a specific room | indoor model, §4 | — |

Default day for a member who gave no detail: sleep 22:00–06:00 in bedroom, home otherwise, plus their commute/activity blocks.

### Formulas
- Block concentration: `C_b = mean over its hours of factor × C_out(h)`, using the **adjusted hourly forecast** (§3). Home blocks use the room model.
- **Time-weighted average**: `TWA = Σ C_b·t_b / 24 h`
- **Cigarette-equivalents**: `cig = TWA / 22` (Berkeley Earth: 22 µg/m³ PM2.5 for 24 h ≈ 1 cigarette/day). Based on concentration, as in the source, not on breathing rate.
- **Inhaled PM2.5 (µg)**: `dose = Σ C_b · VE(age, activity) · t_b`
- "So far today" uses blocks up to now; "projected" uses the whole day.

### Breathing rate VE (m³/h), rounded from EPA Exposure Factors Handbook 2011, Table 6-2 (**VERIFY**)

| Age group | Sleep | Sedentary | Light | Moderate | Vigorous |
|---|---|---|---|---|---|
| 0–4 | 0.20 | 0.20 | 0.45 | 0.90 | 1.7 |
| 5–12 | 0.27 | 0.29 | 0.66 | 1.3 | 2.5 |
| 13–17 | 0.29 | 0.29 | 0.84 | 1.8 | 3.4 |
| 18–59 | 0.30 | 0.25 | 0.72 | 1.6 | 3.0 |
| 60+ | 0.29 | 0.29 | 0.72 | 1.6 | 2.8 |

Activity mapping: sleep → Sleep; home/office/school → Sedentary; commute (seated) → Light; walking → Moderate; sports/running → Vigorous.

**Fixture:** an adult indoors at 120 µg/m³ for 24 h → TWA 120 → **5.5 cigarettes**.

---

## 3. Forecast scaling & clean-air windows

The Open-Meteo CAMS forecast (≈ 45 km grid) tends to under-read Indian winter peaks, so we anchor it to the nearest CPCB station.

1. `r0 = clamp(CPCB_pm25 / OM_pm25_same_period, 0.5, 3.0)`. Compare like for like: if CPCB's value is a 24 h average, use the mean of Open-Meteo's past 24 hourly values (`past_days=1`). If there is no CPCB value, `r0 = 1`.
2. `adj(h) = OM_pm25(h) × (1 + (r0 − 1) · e^(−Δh/12))`, i.e. the correction fades over ~12 h toward the raw model.
3. The hourly **band** uses the PM2.5 breakpoints on hourly values, labelled "hourly PM2.5 band" (NAQI itself is a 24 h index).
4. **Clean-air windows** (per member): within 06:00–22:00 IST, find runs of ≥ 1 h where `adj(h) ≤ okLimit(member)` (§5). Return the best 2 by mean. If none qualify, return the lowest 2 h rolling-mean window as **"least-bad window"**.

---

## 4. Indoor room model (Room Coach)

Single-zone mass balance, solved exactly hour by hour (piecewise-constant inputs):

```
dC_in/dt = P·a·C_out − λ·C_in,     λ = a + k + Q/V
C_ss     = P·a·C_out / λ
C(t)     = C_ss + (C0 − C_ss)·e^(−λt)
t_target = ln((C0 − C_ss) / (T − C_ss)) / λ      (valid when C_ss < T < C0)
```

| Symbol | Meaning | Value | Source |
|---|---|---|---|
| P | PM2.5 penetration | 0.8 | typical, Chen & Zhao 2011 review (**VERIFY**) |
| k | indoor deposition | 0.2 h⁻¹ | typical 0.1–0.4, same review (**VERIFY**) |
| a | air changes/hour, windows closed | 0.5 h⁻¹ | assumption |
| a | air changes/hour, windows open | 5 h⁻¹ | assumption (cross-ventilation 2–10) |
| Q | purifier effective clean-air rate | CADR × 0.8 when on | 0.8 real-world derating, assumption |
| CADR presets | small / medium / large | 150 / 250 / 400 m³/h | typical home units, assumption |
| V | room volume | area × 3.0 m | Indian residential ceiling ≈ 2.75–3.0 m |
| T | "safe" indoor target | 30 µg/m³ | NAQI "Good" PM2.5 upper limit |

Window habits: `mostly_closed` → a = 0.5 all day · `open_morning` → a = 5 at 07–09, else 0.5 · `open_often` → a = 5 at 08–20, else 0.5.

**Outputs per room:** `C_in(now)`, band, `minutesToSafe` (with purifier on; `null` if C_ss ≥ T, i.e. the purifier can't reach target), `ventilateNow = adj(now) < C_in(now)`, best ventilation hour (min `adj(h)` in 06–22).

**Indoor sources** (incense, mosquito coil, biomass cooking, smoking): **qualitative in P0**. They trigger specific recommendations and a note that "your real indoor level is likely higher than estimated". Source-strength terms are a P1 item, added only with cited emission rates.

**Fixture:** 12 m² bedroom (V = 36 m³), C_out = 200, windows closed, purifier medium (Q = 200 m³/h): λ = 0.5 + 0.2 + 5.56 = 6.26 h⁻¹; C_ss = 0.8·0.5·200/6.26 ≈ 12.8 µg/m³. From C0 = 150: t = ln(137.2/17.2)/6.26 ≈ 0.33 h ≈ **20 min**.

---

## 5. Sensitivity & thresholds (product heuristic, not clinical)

`s = base(age) + Σ conditions`, capped at 2.5.

| Age | 0–4 | 5–12 | 13–17 | 18–59 | 60+ |
|---|---|---|---|---|---|
| base | 1.5 | 1.4 | 1.1 | 1.0 | 1.4 |

Conditions: asthma/COPD +0.5 · heart disease +0.5 · pregnancy +0.4.

- `okLimit(member) = max(15, 60 / s)` µg/m³ hourly PM2.5 for "fine to be outdoors"
- `s` is used **only** for ranking actions and choosing windows, never to change cigarette numbers.

---

## 6. Action catalog (what Gemini may recommend)

Each action is a pure function `Day → Day`. Impact = `computeDay(base) − computeDay(withAction)`.

| id | Area of brief | Effect on model | Impact shown |
|---|---|---|---|
| `commute_metro` / `commute_ac_bus` / `commute_ac_car` | low-emission routine + sustainable alternative | change commute factor | Δcig, Δ%, ΔCO₂ |
| `commute_shift_earlier` / `_later` | routine | move commute ±30–60 min to a cleaner hour | Δcig |
| `outdoor_to_window` | routine | move outdoor block into the clean window | Δcig |
| `outdoor_to_indoor` | routine | replace outdoor with home-indoor | Δcig |
| `mask_n95_commute` | routine | × 0.5 on commute blocks (assumption: real protection depends on fit; **VERIFY**) | Δcig |
| `purifier_bedroom_night` | indoor | purifier on 21:00–07:00 in bedroom | Δcig, minutesToSafe |
| `windows_closed_peak` | indoor | a = 0.5 during the worst 4 h | Δcig |
| `ventilate_in_window` | indoor | a = 5 for 30 min in the cleanest hour, closed otherwise | Δcig |
| `carpool` / `combine_trips` | sustainable alternative | emissions only | ΔCO₂ |
| `wet_mop`, `no_incense`, `kitchen_exhaust`, `no_mosquito_coil` | indoor | qualitative | "not quantified" label |

Only actions **relevant** to the member (e.g. no commute actions for someone who doesn't commute) and with **Δ > 0.05 cig** or qualitative relevance enter the catalog sent to Gemini.

---

## 7. Emissions for sustainable alternatives (all **VERIFY** against India GHG Program 2015 road transport emission factors & DMRC data)

| Mode | g CO₂ per passenger-km (placeholder) | Default speed (km/h) |
|---|---|---|
| Walk / cycle | 0 | 4.5 / 12 |
| Metro | 20 | 30 |
| Bus | 20 | 15 |
| Auto (CNG) | 40 | 18 |
| Two-wheeler | 35 | 22 |
| Car (petrol, 1.5 occupants) | 100 | 20 |

Distance = user-entered km, else `minutes × speed / 60`.

CO₂ display follows `Impact.co2Mode`: `'number'` only for a factor marked `verified: true` (C-2a); `'qualitative'` while it is unverified (`deltaCo2g: null`, `co2Direction: 'lower' | 'higher'` from the sign, shown as "lower/higher CO₂ (estimate)"); `'none'` when the action has no CO₂ effect. `exposureQuantified` covers the exposure numbers only.

---

## 8. Display rules

- Cigarettes: 1 decimal. Inhaled µg: nearest 10. Percent: integer. Signed deltas (`−1.8`).
- Never show more precision than the model supports; every derived number has an "estimate" tooltip with its formula.
- AQI always with band name + icon (never colour alone).

## 9. Sources

- CPCB National Air Quality Index (2014) technical document; data.gov.in real-time AQI feed
- Berkeley Earth, *Air Pollution and Cigarette Equivalence*: https://berkeleyearth.org/air-pollution-and-cigarette-equivalence
- Goel & Gurjar 2015, *Atmospheric Environment* 123:129–138 (Delhi on-road microenvironments)
- Apte et al. 2011, *Atmospheric Environment* (auto-rickshaw PM2.5 1.5× ambient)
- Shiva et al. 2021 (Delhi personal exposure by mode: metro 72, AC car 89, walking 259, rickshaw 266 µg/m³)
- U.S. EPA Exposure Factors Handbook 2011, ch. 6, Table 6-2
- Chen & Zhao 2011, *Atmospheric Environment*: review of indoor/outdoor particle relationships (penetration, deposition)
- India GHG Program 2015, *India Specific Road Transport Emission Factors*
