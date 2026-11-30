import type { AgeGroup, CommuteMode, Condition, WindowHabit } from './schemas'

/**
 * A scientific constant and where it comes from (docs/SCIENCE.md). `verified` is true only for published
 * standards and definitions; everything SCIENCE.md marks VERIFY or "assumption" stays false until task C-2
 * checks it against the cited source.
 */
export interface Constant<T> {
  readonly value: T
  readonly source: string
  readonly verified: boolean
}
const fact = <T>(value: T, source: string, verified = false): Constant<T> => ({ value, source, verified })

// ── AQI (SCIENCE §1) ─────────────────────────────────────────────────────────────
export type Pollutant = 'pm25' | 'pm10' | 'no2' | 'o3' | 'co' | 'so2' | 'nh3'
export const POLLUTANTS: readonly Pollutant[] = ['pm25', 'pm10', 'no2', 'o3', 'co', 'so2', 'nh3']

const CPCB = 'CPCB National Air Quality Index (2014), breakpoint table'
const SEVERE_UPPER = 'Severe upper limit from common open-source CPCB implementations'

/** AQI at each band edge: Good 0–50, Satisfactory 51–100, Moderate 101–200, Poor 201–300, Very Poor 301–400, Severe 401–500. */
export const AQI_EDGES = fact<readonly number[]>([0, 50, 100, 200, 300, 400, 500], CPCB, true)

/**
 * Concentration at each band edge (µg/m³; CO in mg/m³), read as continuous ranges (SCIENCE §1.2).
 * A 7th edge is a Severe upper limit for interpolation; without one, values above Severe clamp to 401.
 */
export const NAQI_BREAKPOINTS: Readonly<Record<Pollutant, Constant<readonly number[]>>> = {
  pm25: fact([0, 30, 60, 90, 120, 250, 380], `${CPCB}; ${SEVERE_UPPER} (250→380)`),
  pm10: fact([0, 50, 100, 250, 350, 430, 510], `${CPCB}; ${SEVERE_UPPER} (430→510)`),
  no2: fact([0, 40, 80, 180, 280, 400], CPCB, true),
  o3: fact([0, 50, 100, 168, 208, 748], CPCB, true),
  co: fact([0, 1, 2, 10, 17, 34], CPCB, true),
  so2: fact([0, 40, 80, 380, 800, 1600], CPCB, true),
  nh3: fact([0, 200, 400, 800, 1200, 1800], CPCB, true),
}
/** Sub-index when a pollutant without a Severe upper limit is above its Severe lower bound. */
export const SEVERE_CLAMP = fact(401, 'SCIENCE §1.3: clamp until a verified upper limit is added')
/** CPCB validity rule: at least 3 pollutants, one of them PM2.5 or PM10. */
export const MIN_POLLUTANTS = fact(3, 'CPCB NAQI validity rule', true)

// ── Exposure (SCIENCE §2) ────────────────────────────────────────────────────────
/** Microenvironment of a day block. `home` uses the indoor room model (SCIENCE §4). */
export type Place =
  'outdoor' | 'roadside' | 'auto' | 'two_wheeler' | 'bus' | 'car_open' | 'car_ac' | 'metro' | 'office' | 'home'
/** Breathing-rate category (SCIENCE §2 activity mapping). */
export type Activity = 'sleep' | 'sedentary' | 'light' | 'moderate' | 'vigorous'

const GG = 'Goel & Gurjar 2015, Atmos. Environ. 123:129–138'
/** Concentration in each microenvironment as a multiple of ambient PM2.5. */
export const EXPOSURE_FACTORS: Readonly<Record<Exclude<Place, 'home'>, Constant<number>>> = {
  outdoor: fact(1.0, 'definition: outdoors, park or ground = ambient', true),
  roadside: fact(1.2, 'assumption: Shiva et al. 2021 found walking ≈ rickshaw-level in Delhi'),
  auto: fact(1.3, `${GG} (+30% vs off-road); Apte et al. 2011 found 1.5×`),
  two_wheeler: fact(1.3, 'assumption: open and on-road, like an auto'),
  bus: fact(1.2, GG),
  car_open: fact(1.2, GG),
  car_ac: fact(0.5, `${GG} (−50%)`),
  metro: fact(0.8, `${GG} (−20%)`),
  office: fact(0.7, 'assumption: typical I/O ratio 0.5–0.8 for closed, unfiltered buildings'),
}
/** Multiplier on commute blocks with a well-fitted N95 (SCIENCE §6). */
export const N95_FACTOR = fact(0.5, 'assumption: real protection depends on fit')

const ve = (
  sleep: number,
  sedentary: number,
  light: number,
  moderate: number,
  vigorous: number,
): Record<Activity, number> => ({ sleep, sedentary, light, moderate, vigorous })
/** Breathing rate VE in m³/h by age group and activity. */
export const BREATHING_RATE = fact<Readonly<Record<AgeGroup, Record<Activity, number>>>>(
  {
    '0_4': ve(0.2, 0.2, 0.45, 0.9, 1.7),
    '5_12': ve(0.27, 0.29, 0.66, 1.3, 2.5),
    '13_17': ve(0.29, 0.29, 0.84, 1.8, 3.4),
    '18_59': ve(0.3, 0.25, 0.72, 1.6, 3.0),
    '60_plus': ve(0.29, 0.29, 0.72, 1.6, 2.8),
  },
  'U.S. EPA Exposure Factors Handbook 2011, ch. 6, Table 6-2 (rounded)',
)

/** 24-h mean PM2.5 (µg/m³) equivalent to one cigarette a day. */
export const CIGARETTE_PM25 = fact(22, 'Berkeley Earth, Air Pollution and Cigarette Equivalence')

/** Default day for a member who gave no detail (SCIENCE §2). Office and school stays are assumptions. */
export const DEFAULT_DAY = {
  sleep: { start: '22:00', minutes: 480 },
  office: { start: '09:00', minutes: 540 },
  school: { start: '08:00', minutes: 360 },
} as const

// ── Indoor room model (SCIENCE §4) ───────────────────────────────────────────────
const CZ = 'Chen & Zhao 2011, Atmos. Environ. (indoor/outdoor particle review)'
export const INDOOR = {
  /** P: fraction of outdoor PM2.5 that gets through the building shell. */
  penetration: fact(0.8, `${CZ}, typical`),
  /** k: indoor deposition rate, h⁻¹. */
  deposition: fact(0.2, `${CZ}, typical 0.1–0.4`),
  /** a: air changes per hour with windows closed / open. */
  achClosed: fact(0.5, 'assumption'),
  achOpen: fact(5, 'assumption: cross-ventilation 2–10'),
  /** Real-world share of a purifier's rated CADR. */
  purifierDerating: fact(0.8, 'assumption: real-world derating'),
  /** T: "safe" indoor PM2.5 target, µg/m³. */
  safePm25: fact(30, 'CPCB NAQI "Good" PM2.5 upper limit', true),
} as const
/** Purifier clean-air delivery rates (m³/h) for the onboarding presets. */
export const CADR_PRESETS = fact({ small: 150, medium: 250, large: 400 } as const, 'assumption: typical home units')
/** Hours (IST) with windows open for each habit; every other hour is closed. */
export const WINDOW_OPEN_HOURS: Readonly<Record<WindowHabit, readonly number[]>> = {
  mostly_closed: [],
  open_morning: [7, 8],
  open_often: [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
}

// ── Sensitivity (SCIENCE §5, a product heuristic, not clinical) ──────────────────
const HEURISTIC = 'product heuristic (SCIENCE §5), not clinical'
export const SENSITIVITY = fact(
  {
    base: { '0_4': 1.5, '5_12': 1.4, '13_17': 1.1, '18_59': 1.0, '60_plus': 1.4 } satisfies Record<AgeGroup, number>,
    conditions: { asthma_copd: 0.5, heart: 0.5, pregnancy: 0.4 } satisfies Record<Condition, number>,
    cap: 2.5,
  },
  HEURISTIC,
)
/** okLimit = max(floor, base / s), hourly PM2.5 in µg/m³. */
export const OK_LIMIT = fact({ base: 60, floor: 15 }, HEURISTIC)

// ── Forecast scaling (SCIENCE §3) ────────────────────────────────────────────────
export const FORECAST = fact(
  { minScale: 0.5, maxScale: 3, fadeHours: 12, windowFrom: 6, windowTo: 22 },
  'design choice: anchor CAMS to the nearest CPCB station, fading over ~12 h (SCIENCE §3)',
)

// ── Commute emissions (SCIENCE §7) ───────────────────────────────────────────────
const GHG = 'placeholder: VERIFY against India GHG Program 2015 road transport factors and DMRC data'
/** g CO₂ per passenger-km. */
export const CO2_G_PER_PKM: Readonly<Record<CommuteMode, Constant<number>>> = {
  none: fact(0, 'no trip', true),
  walk: fact(0, 'no tailpipe emissions', true),
  cycle: fact(0, 'no tailpipe emissions', true),
  metro: fact(20, GHG),
  bus: fact(20, GHG),
  auto: fact(40, `${GHG} (CNG)`),
  two_wheeler: fact(35, GHG),
  car_open: fact(100, `${GHG} (petrol, 1.5 occupants)`),
  car_ac: fact(100, `${GHG} (petrol, 1.5 occupants)`),
}
/** Default door-to-door speed (km/h), used for distance when no km was entered. */
export const SPEED_KMH: Readonly<Record<CommuteMode, Constant<number>>> = {
  none: fact(0, 'no trip', true),
  walk: fact(4.5, 'assumption'),
  cycle: fact(12, 'assumption'),
  metro: fact(30, 'assumption'),
  bus: fact(15, 'assumption'),
  auto: fact(18, 'assumption'),
  two_wheeler: fact(22, 'assumption'),
  car_open: fact(20, 'assumption'),
  car_ac: fact(20, 'assumption'),
}
/** Share of a car commute's per-passenger CO₂ saved by carpooling (1.5 → 3 occupants). */
export const CARPOOL_SAVING = fact(0.5, 'assumption: doubling occupancy halves per-passenger CO₂')
