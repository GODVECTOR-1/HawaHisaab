import { CARPOOL_SAVING, CO2_G_PER_PKM, SPEED_KMH } from './constants'
import type { CommuteMode, Impact, MemberDraft } from './schemas'

export type Co2Fields = Pick<Impact, 'co2Mode' | 'deltaCo2g' | 'co2Direction'>
type Commute = Pick<MemberDraft, 'commuteMode' | 'commuteKm' | 'commuteMinutes'>

export const NO_CO2: Co2Fields = { co2Mode: 'none', deltaCo2g: null, co2Direction: null }

/** One-way commute distance: the entered km, else minutes × default speed / 60 (SCIENCE §7). */
export function commuteKm(c: Commute): number {
  if (c.commuteMode === 'none') return 0
  return c.commuteKm ?? ((c.commuteMinutes ?? 0) * SPEED_KMH[c.commuteMode].value) / 60
}

/** g CO₂ per passenger for one trip: factor(mode) × km (SCIENCE §7; factors are placeholders until verified). */
export const commuteCo2 = (mode: CommuteMode, km: number): number => CO2_G_PER_PKM[mode].value * km

/**
 * How a CO₂ change is shown (Impact.co2Mode): 'number' with grams only when every factor behind it is verified;
 * 'qualitative' with the direction from the sign (reliable even when the size isn't); 'none' when nothing changes.
 */
export function co2Effect(deltaG: number, verified: boolean): Co2Fields {
  if (deltaG === 0 || !Number.isFinite(deltaG)) return NO_CO2
  if (verified) return { co2Mode: 'number', deltaCo2g: Math.round(deltaG) + 0, co2Direction: null }
  return { co2Mode: 'qualitative', deltaCo2g: null, co2Direction: deltaG < 0 ? 'lower' : 'higher' }
}

/** The distance is trustworthy when the person entered it, or when the speed it came from is verified. */
const distanceVerified = (c: Commute) => c.commuteKm !== null || SPEED_KMH[c.commuteMode].verified

/** Daily CO₂ change of switching the commute (out and back) to `to`: 2 × km × (factor(to) − factor(from)). */
export function modeSwitchCo2(c: Commute, to: CommuteMode): Co2Fields {
  const km = commuteKm(c)
  const verified = CO2_G_PER_PKM[c.commuteMode].verified && CO2_G_PER_PKM[to].verified && distanceVerified(c)
  return co2Effect(2 * (commuteCo2(to, km) - commuteCo2(c.commuteMode, km)), verified)
}

/** Daily CO₂ saved by carpooling a car commute: −2 × car CO₂ × share saved (SCIENCE §7, assumption). */
export function carpoolCo2(c: Commute): Co2Fields {
  const verified = CO2_G_PER_PKM[c.commuteMode].verified && CARPOOL_SAVING.verified && distanceVerified(c)
  return co2Effect(-2 * commuteCo2(c.commuteMode, commuteKm(c)) * CARPOOL_SAVING.value, verified)
}
