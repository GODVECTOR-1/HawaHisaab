import { bandFromPm25 } from './aqi'
import { FORECAST, INDOOR, WINDOW_OPEN_HOURS } from './constants'
import type { Band, RoomDraft } from './schemas'

export type RoomInput = Pick<RoomDraft, 'areaM2' | 'heightM' | 'purifierCadr' | 'windowHabit'>
export interface RoomOptions {
  /** Hours (0–23) the purifier runs. Default: never (owning one isn't running it; the purifier action shows the gain). */
  purifierOnHours?: readonly number[]
  /** Hours with windows open. Default: the room's window habit. */
  windowOpenHours?: readonly number[]
  /** An hour in which windows open for 30 minutes (the hour's mean air-change rate is used). */
  ventilateHour?: number
}
export interface RoomState {
  indoorPm25Now: number
  band: Band
  minutesToSafe: number | null
  ventilateNow: boolean
  bestVentilationHour: number | null
}

const { penetration, deposition, achClosed, achOpen, purifierDerating, safePm25 } = INDOOR
const HOURS = 24

/** Purifier clean-air rate Q = CADR × 0.8 (real-world derating), m³/h; 0 without a purifier. */
const cleanAirRate = (room: RoomInput) => (room.purifierCadr ?? 0) * purifierDerating.value
/** λ = a + k + Q/V, h⁻¹, with V = area × height. */
const lossRate = (room: RoomInput, ach: number, q: number) => ach + deposition.value + q / (room.areaM2 * room.heightM)

/**
 * Indoor PM2.5 per hour (24 hourly means) from a single-zone mass balance, solved exactly hour by hour with
 * piecewise-constant inputs: dC/dt = P·a·C_out − λ·C, C_ss = P·a·C_out / λ, C(t) = C_ss + (C0 − C_ss)·e^(−λt).
 * Starts from hour 0's steady state. Source: SCIENCE.md §4 (P, k from Chen & Zhao 2011; a, derating assumed).
 */
export function roomHourly(room: RoomInput, hourlyOutdoorPm25: readonly number[], options: RoomOptions = {}): number[] {
  if (hourlyOutdoorPm25.length !== HOURS) throw new RangeError(`hourlyOutdoorPm25 needs ${HOURS} values`)
  const open = new Set(options.windowOpenHours ?? WINDOW_OPEN_HOURS[room.windowHabit])
  const purifier = new Set(options.purifierOnHours ?? [])
  const q = cleanAirRate(room)
  let c = NaN
  return hourlyOutdoorPm25.map((out, hour) => {
    const ach = open.has(hour)
      ? achOpen.value
      : hour === options.ventilateHour
        ? (achOpen.value + achClosed.value) / 2
        : achClosed.value
    const lambda = lossRate(room, ach, purifier.has(hour) ? q : 0)
    const steady = (penetration.value * ach * out) / lambda
    if (Number.isNaN(c)) c = steady
    // Mean over the hour of C_ss + (C0 − C_ss)·e^(−λt) is C_ss + (C0 − C_ss)·(1 − e^(−λ)) / λ.
    const mean = steady + ((c - steady) * (1 - Math.exp(-lambda))) / lambda
    c = steady + (c - steady) * Math.exp(-lambda)
    return mean
  })
}

/**
 * Minutes until the room reaches `target` with the purifier on (if it has one) and windows closed:
 * t = ln((C0 − C_ss) / (T − C_ss)) / λ (SCIENCE §4). 0 if already there; null if C_ss ≥ T (unreachable).
 */
export function minutesToSafe(
  room: RoomInput,
  cNow: number,
  cOut: number,
  target: number = safePm25.value,
): number | null {
  if (cNow <= target) return 0
  const lambda = lossRate(room, achClosed.value, cleanAirRate(room))
  const steady = (penetration.value * achClosed.value * cOut) / lambda
  if (steady >= target) return null
  return Math.round((Math.log((cNow - steady) / (target - steady)) / lambda) * 60)
}

/** Opening windows helps only while outdoor air is cleaner than indoor: C_out < C_in. */
export const ventilateNow = (cIn: number, cOut: number): boolean => cOut < cIn

/** Hour in [from, to) with the lowest outdoor PM2.5 (the best time to air the home), or null if none. */
export function bestVentilationHour(
  hourly: readonly number[],
  from: number = FORECAST.value.windowFrom,
  to: number = FORECAST.value.windowTo,
): number | null {
  let best: number | null = null
  for (let h = Math.max(0, from); h < Math.min(to, hourly.length); h++) {
    const value = hourly[h] ?? NaN
    if (Number.isFinite(value) && (best === null || value < (hourly[best] ?? Infinity))) best = h
  }
  return best
}

/** The indoor card for one room at `nowHour` (0–23): level and band, minutes to safe, ventilate now, best hour later today. */
export function roomState(
  room: RoomInput,
  hourlyOutdoorPm25: readonly number[],
  nowHour: number,
  options: RoomOptions = {},
): RoomState {
  const hour = Math.min(HOURS - 1, Math.max(0, Math.floor(nowHour)))
  const indoorPm25Now = roomHourly(room, hourlyOutdoorPm25, options)[hour] ?? 0
  const out = hourlyOutdoorPm25[hour] ?? 0
  return {
    indoorPm25Now,
    band: bandFromPm25(indoorPm25Now),
    minutesToSafe: minutesToSafe(room, indoorPm25Now, out),
    ventilateNow: ventilateNow(indoorPm25Now, out),
    bestVentilationHour: bestVentilationHour(hourlyOutdoorPm25, Math.max(FORECAST.value.windowFrom, hour)),
  }
}
