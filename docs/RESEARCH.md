# Research: similar apps, gaps, and our angle

Researched 28 Nov 2026. Competitor details come from the authors' own write-ups; claims were not tested hands-on.

## 1. What already exists

| App | Pitch | Notable features | AI / data | Admitted gaps |
|---|---|---|---|---|
| **Saans** (AWS Builder) | AQI companion for families and city officials | Profile-based advice, 48 h forecast with "why the line jumps", route planner (3 routes), Hindi/English chat, daily quiz, government view (fires, ventilation index) | Rules decide, Bedrock optional for wording. Open-Meteo, NASA FIRMS, OpenAQ | AQI indicative not CPCB; ward forecast Delhi-only; health text not clinician-reviewed |
| **India Air Advisor** | "Should I go out today?" chat for any Indian town | Chat, 412-city map, 96 h chart, email alerts | Groq gpt-oss-120b + Strands agent. Open-Meteo CAMS only (said OpenAQ India data was stale) | Model estimates, not sensor readings |
| **SaansCompass** | Describe your day in words and get an hour-by-hour plan | Cleanest hours, GRAP rule cards (Cedar policies), indoor window planner, route planner, **"dose saved" + weekly diary**, read-aloud, Hindi | Govt station feed with fallbacks. AI never decides rules | Govt feed not always reachable; model once called AQI 218 "moderate" |
| **UrbanWise** | Early smoke warning for North India | Smoke back-trajectory to farm fires, forward smoke alert, **School Mode** (go/limit/cancel), 3 languages | Gemini writes wording only. CAMS via Open-Meteo, NASA FIRMS | Coarse trajectory model; only 8 cities |
| **HawaCommand** | Dispatch and verification for Delhi's anti-smog fleet | 500 m grid, cause labels, officer-approved dispatch, citizen photo reports | Bedrock agents, SageMaker | Vehicles and data simulated |
| **Saaf Hawa** | AI AQI dashboard, Delhi-NCR | Live stations, group advice (workers/kids/elderly), best outdoor time | Gemini + AQICN | Forecasting and satellite data are future plans |
| **AQAI** (Devpost) | Location-based health guidance via Gemini chat | — | Gemini | Page blocked, not read |
| **AirY** (GitHub) | Onboarding-based sensitivity profile, safe routes | — | — | Page timed out, not read |
| **IQAir AirVisual** | Global consumer leader (5M+ installs, 4.7★) | Pollutant breakdown, forecasts, monitor sync | Proprietary | Not personalised to households |
| **SAMEER** (CPCB official) | Govt AQI app; v2.0 Sept 2025 adds alerts | Official station data | CPCB | 3.8★, basic UX |

## 2. Pattern analysis

**Everyone has:** an AQI number or map, group-based health tips (kids, elderly, asthma), an AI chat, Hindi support, and alerts.

**Rare (seen once):** route planner, GRAP rule cards, dose-saved metric, School Mode, smoke trajectories.

**Nobody does:**
- A **per-person daily budget** expressed in an intuitive unit (cigarette-equivalents), tracked against the day.
- A **live what-if simulator** where toggling a choice (commute mode, walk time, purifier, windows) instantly shows the change in the budget.
- **Household-level planning**: several members with different sensitivities on one screen, each with their own morning, afternoon and evening plan.
- **Room-by-room indoor coaching** using a physical model (room size, purifier strength, window habit), e.g. "your bedroom purifier needs ~25 min to bring PM2.5 to a safe level; start it at 9:35 pm".
- **Impact on both health and emissions** for each sustainable alternative.

## 3. Our angle: three hooks, one model

1. **Breath Budget.** Each member's time-weighted PM2.5 exposure for today, converted to cigarette-equivalents (Berkeley Earth: 22 µg/m³ for 24 h ≈ 1 cigarette). Shown as an animated ring.
2. **Family Air Plan.** Gemini writes a personal morning, afternoon and evening plan for each member, built on clean-air windows from the hourly forecast.
3. **Indoor Room Coach.** A mass-balance model per room gives estimated indoor PM2.5, minutes-to-clean, and when to ventilate.

All three use one deterministic exposure model in `lib/core`, so every suggestion has a computed impact ("−1.8 cigarettes for Dadi today") that Gemini explains but never invents. This answers the brief's "clearly explaining the direct impact of their choices" more directly than any rival.

**Lessons borrowed from rivals:**
- Gemini writes words only; code decides numbers (Saans, UrbanWise, SaansCompass all landed here).
- Always show the band name next to the number (SaansCompass's "218 = moderate" bug).
- Honest labels: "CPCB station reading" vs "model estimate".
- Pre-fetch the all-India feed once, then serve many users from cache (India Air Advisor).

## 4. Data source evaluation

| Source | Real-time? | Forecast? | Key | Notes |
|---|---|---|---|---|
| **CPCB via data.gov.in**, resource `3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69` | Yes, hourly, ~500 stations | No | Free (register) | **User's choice → primary.** ⚠️ The official resource page says the API "does not exist" and offers a "Request API" button, while community tutorials call this resource successfully. **First build task is a live test call.** Fields seen in tutorials: `state, city, station, last_update, latitude, longitude, pollutant_id, pollutant_min, pollutant_max, pollutant_avg`. The shared sample key is capped at 10 records, so a personal key is required. |
| **Open-Meteo Air Quality** | Model (CAMS) | **Yes, hourly, up to ~5 days** | None | Needed for the planner and clean-air windows. Global CAMS ≈ 0.4° (~45 km); tends to under-read Indian peaks, so we scale it to the nearest CPCB reading (see SCIENCE.md §3). Also the fallback when CPCB is down or too far away. |
| WAQI / AQICN | Yes | Limited | Free token | Documented contingency only, not built (YAGNI). |
| OpenAQ v3 | Yes | No | Free key | Rival reported stale India data. Skipped. |
| Google Air Quality API | Yes | Yes | Billing | Has group health advice, but needs billing. Skipped. |

## 5. Sources

- Saans: https://builder.aws.com/content/3KZ7FdzxOyceYORY66hxJ3IUgHM/a-day-with-saans-an-air-quality-app-for-indian-cities-that-tells-you-what-to-do-not-just-what-the-aqi-is
- India Air Advisor: https://builder.aws.com/content/3KYkyoV6zy30Rov3Q6KFVj7AZxA/india-air-advisor-asking-the-air-before-you-go-out
- SaansCompass: https://builder.aws.com/content/3KYdejMrXOvrXn9k7Sq2j1fWXTO/saanscompass
- UrbanWise: https://builder.aws.com/content/3KXJl2cqBX99KkyhIiVaM5v8zDk/a-child-cant-fix-delhis-air-an-early-warning-can-protect-them
- HawaCommand: https://builder.aws.com/content/3KXsWKH9QJGjHQnmHQ31atGLxnn/did-the-sprinkler-even-come
- Saaf Hawa: https://www.commudle.com/builds/saaf-hawa-aqi-delhi-real-time-air-quality-monitoring-with-ai-insights
- AQAI: https://devpost.com/software/aqai · AirY: https://github.com/IAK143/AirY
- IQAir AirVisual (Play Store): https://play.google.com/store/apps/details/?id=com.airvisual
- Air-quality app roundup: https://filterbuy.com/resources/air-quality-aqi/best-air-quality-app
- data.gov.in resource page: https://www.data.gov.in/resource/real-time-air-quality-index-various-locations
- CPCB API tutorial: https://www.listendata.com/2022/07/pollution-in-india-real-time-aqi-data.html
- Open-Meteo Air Quality API: https://open-meteo.com/en/docs/air-quality-api
- OpenAQ API key docs: https://docs.openaq.org/using-the-api/api-key
- Google Air Quality API: https://developers.google.com/maps/documentation/air-quality/overview
- Berkeley Earth, cigarette equivalence: https://berkeleyearth.org/air-pollution-and-cigarette-equivalence
- Goel & Gurjar 2015, Delhi on-road exposure: https://urbanemissions.info/wp-content/uploads/docs/2015-12-AE-Delhi-On-Road-Exposures.pdf
- Apte et al. 2011, auto-rickshaw exposure: https://eaei.lbl.gov/publications/concentrations-fine-ultrafine-and
- EPA Exposure Factors Handbook ch. 6 (inhalation rates): https://www.epa.gov/sites/production/files/2015-09/documents/efh-chapter06.pdf
