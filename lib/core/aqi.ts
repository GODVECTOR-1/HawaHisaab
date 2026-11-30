import { AQI_EDGES, MIN_POLLUTANTS, NAQI_BREAKPOINTS, POLLUTANTS, SEVERE_CLAMP, type Pollutant } from './constants'
import { Band } from './schemas'

export type Pollutants = Partial<Record<Pollutant, number | null>>
export interface AqiResult {
  /** null when the CPCB validity rule fails (then `band` is the PM2.5 band, if PM2.5 is known). */
  aqi: number | null
  band: Band | null
  dominant: Pollutant | null
  /** Rounded sub-index of every usable pollutant. */
  subIndices: Partial<Record<Pollutant, number>>
}

const usable = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
const AQI_CAP = 500

/**
 * NAQI sub-index of one pollutant: I = (I_hi − I_lo) / (B_hi − B_lo) × (C − B_lo) + I_lo over continuous ranges,
 * capped at 500. Above the Severe lower bound: PM2.5/PM10 interpolate to their Severe upper limit, others clamp to 401.
 * Source: CPCB National AQI (2014); SCIENCE.md §1. Returns null for missing, NA or negative values.
 */
export function subIndex(pollutant: Pollutant, concentration: number | null | undefined): number | null {
  if (!usable(concentration)) return null
  const edges = NAQI_BREAKPOINTS[pollutant].value
  const index = AQI_EDGES.value
  for (let i = 1; i < edges.length; i++) {
    const bHi = edges[i] ?? 0
    if (concentration <= bHi) {
      const bLo = edges[i - 1] ?? 0
      const iLo = index[i - 1] ?? 0
      const iHi = index[i] ?? 0
      return Math.min(AQI_CAP, ((iHi - iLo) / (bHi - bLo)) * (concentration - bLo) + iLo)
    }
  }
  // Past the last edge: the Severe upper limit when the table has one (7 edges), else the Severe clamp.
  return edges.length === AQI_EDGES.value.length ? AQI_CAP : SEVERE_CLAMP.value
}

/**
 * Inverse of subIndex on the same continuous ranges: C = (I − I_lo) × (B_hi − B_lo) / (I_hi − I_lo) + B_lo.
 * The CPCB feed publishes sub-indices, not concentrations (C-1: as concentrations, half the stations would read
 * PM2.5 > PM10). Null for missing values and past the table (non-PM pollutants above 400, any index above 500).
 */
export function concentrationFromSubIndex(pollutant: Pollutant, index: number | null | undefined): number | null {
  if (!usable(index)) return null
  const edges = NAQI_BREAKPOINTS[pollutant].value
  const bounds = AQI_EDGES.value
  for (let i = 1; i < edges.length; i++) {
    const iHi = bounds[i] ?? 0
    if (index <= iHi) {
      const iLo = bounds[i - 1] ?? 0
      const bLo = edges[i - 1] ?? 0
      return ((index - iLo) * ((edges[i] ?? 0) - bLo)) / (iHi - iLo) + bLo
    }
  }
  return null
}

/** The first band whose upper bound holds `value`; past the last bound it is Severe. */
function bandFrom(value: number, upperBounds: readonly number[]): Band {
  const i = upperBounds.findIndex(bound => value <= bound)
  return Band.options[i === -1 ? Band.options.length - 1 : i] ?? 'severe'
}

/** Band from an AQI value: 0–50 Good · 51–100 Satisfactory · 101–200 Moderate · 201–300 Poor · 301–400 Very Poor · 401–500 Severe (CPCB). */
export const bandFromAqi = (aqi: number): Band => bandFrom(aqi, AQI_EDGES.value.slice(1, -1))

/** Hourly or 24-h PM2.5 band from the PM2.5 breakpoints: ≤30 · ≤60 · ≤90 · ≤120 · ≤250 · above (CPCB). */
export const bandFromPm25 = (pm25: number): Band => bandFrom(pm25, NAQI_BREAKPOINTS.pm25.value.slice(1, 6))

/**
 * AQI from per-pollutant sub-indices (as the CPCB feed publishes them): AQI = max, dominant = argmax (CPCB NAQI).
 * Valid only with ≥ 3 usable pollutants including PM2.5 or PM10; otherwise `aqi: null` and the band of `pm25` (µg/m³).
 */
export function aqiFromSubIndices(indices: Pollutants, pm25: number | null | undefined): AqiResult {
  const subIndices: Partial<Record<Pollutant, number>> = {}
  let dominant: Pollutant | null = null
  let max = -1
  for (const p of POLLUTANTS) {
    const value = indices[p]
    if (!usable(value)) continue
    subIndices[p] = Math.round(value)
    if (value > max) {
      max = value
      dominant = p
    }
  }
  const count = Object.keys(subIndices).length
  const hasPm = subIndices.pm25 !== undefined || subIndices.pm10 !== undefined
  if (count < MIN_POLLUTANTS.value || !hasPm) {
    return { aqi: null, band: usable(pm25) ? bandFromPm25(pm25) : null, dominant: null, subIndices }
  }
  const aqi = Math.round(max)
  return { aqi, band: bandFromAqi(aqi), dominant, subIndices }
}

/** AQI from concentrations (µg/m³; CO in mg/m³): each sub-index, then aqiFromSubIndices (CPCB NAQI, SCIENCE §1). */
export const computeAqi = (pollutants: Pollutants): AqiResult =>
  aqiFromSubIndices(Object.fromEntries(POLLUTANTS.map(p => [p, subIndex(p, pollutants[p])])), pollutants.pm25)
