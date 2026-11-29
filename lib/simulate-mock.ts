import type { Impact, MemberDraft } from './types'

// ponytail: placeholder factors so the What-If feels right; lib/core (AG-5) replaces simulate() with the SCIENCE.md model.

export type Mode = 'auto' | 'bus' | 'metro' | 'car_ac' | 'walk'
export const modes: Mode[] = ['auto', 'bus', 'metro', 'car_ac', 'walk']
export type Choices = { mode: Mode; moveOutdoor: boolean; n95: boolean; purifiers: Record<string, boolean>; windowsClosed: boolean }
export type Base = { cig: number; ug: number; mode: MemberDraft['commuteMode']; shares: { commute: number; outdoor: number; indoor: number }; rooms: string[] }

// In-vehicle exposure relative to an auto-rickshaw, and grams of CO₂ per km (sign only is shown while unverified).
const exposure: Record<Mode, number> = { auto: 1, bus: 0.85, metro: 0.45, car_ac: 0.4, walk: 0.95 }
const co2PerKm: Record<Mode, number> = { auto: 60, bus: 30, metro: 15, car_ac: 170, walk: 0 }
const asMode = (mode: Base['mode']): Mode => (modes as string[]).includes(mode) ? mode as Mode : 'auto'

export const startChoices = (base: Base): Choices => ({ mode: asMode(base.mode), moveOutdoor: false, n95: false, purifiers: Object.fromEntries(base.rooms.map(room => [room, false])), windowsClosed: false })

export function simulate(base: Base, choices: Choices) {
  const from = asMode(base.mode)
  const commute = base.shares.commute * (exposure[choices.mode] / exposure[from]) * (choices.n95 ? 0.4 : 1)
  const outdoor = base.shares.outdoor * (choices.moveOutdoor ? 0.55 : 1)
  const purifiersOn = Object.values(choices.purifiers).filter(Boolean).length
  const indoor = base.shares.indoor * Math.max(0.45, 1 - 0.22 * purifiersOn) * (choices.windowsClosed ? 0.9 : 1)
  const factor = commute + outdoor + indoor
  const cig = Math.round(base.cig * factor * 10) / 10
  const deltaCig = Math.round((cig - base.cig) * 10) / 10
  const deltaPct = Math.round((factor - 1) * 100)
  const modeChanged = base.shares.commute > 0 && choices.mode !== from
  const co2 = co2PerKm[choices.mode] - co2PerKm[from]
  const impact: Impact = { deltaCig, deltaPct, deltaUg: Math.round(base.ug * (factor - 1)), exposureQuantified: true, co2Mode: modeChanged && co2 !== 0 ? 'qualitative' : 'none', deltaCo2g: null, co2Direction: modeChanged && co2 !== 0 ? (co2 < 0 ? 'lower' : 'higher') : null }
  return { cig, ug: Math.round(base.ug * factor), deltaCig, deltaPct, impact }
}

/** Maps a plan action to the What-If switch it presets (Family → "Try it"). */
export function presetFor(actionId: string | null, choices: Choices): Choices {
  switch (actionId) {
    case 'commute_metro': return { ...choices, mode: 'metro' }
    case 'commute_n95': return { ...choices, n95: true }
    case 'outdoor_to_window': case 'walk_to_window': case 'sports_to_window': case 'skip_morning_walk': return { ...choices, moveOutdoor: true }
    case 'purifier_bedroom_night': return { ...choices, purifiers: Object.fromEntries(Object.keys(choices.purifiers).map((room, i) => [room, i === 0 || choices.purifiers[room]])) }
    case 'windows_closed_peaks': return { ...choices, windowsClosed: true }
    default: return choices
  }
}
