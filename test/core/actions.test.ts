import { describe, expect, it } from 'vitest'
import {
  applyAction,
  baseScenario,
  candidateActions,
  evaluate,
  householdActions,
  impactBetween,
  type ActionRoom,
} from '../../lib/core/actions'
import { aarav, dadi, delhiDay, kabir, riya, rooms } from './fixtures'

const context = { hourlyOutdoorPm25: delhiDay }
const ids = (member: typeof riya, r: readonly ActionRoom[] = rooms, ctx = context) =>
  candidateActions(member, r, ctx).map(a => a.id)

describe('candidateActions', () => {
  it('offers a commuter cleaner modes, best first, with sign-correct impacts', () => {
    const actions = candidateActions(riya, rooms, context)
    const metro = actions.find(a => a.id === 'commute_metro')
    expect(metro?.impact).toMatchObject({
      exposureQuantified: true,
      co2Mode: 'qualitative',
      co2Direction: 'lower',
      deltaCo2g: null,
    })
    expect(metro?.impact.deltaCig).toBeLessThan(0)
    expect(actions.find(a => a.id === 'commute_ac_car')?.impact.co2Direction).toBe('higher')
    expect(actions.find(a => a.id === 'mask_n95_commute')?.impact.co2Mode).toBe('none')
    const deltas = actions.map(a => a.impact.deltaCig ?? 0)
    expect(deltas).toEqual([...deltas].sort((a, b) => a - b))
    expect(metro?.when).toEqual({ start: '08:30', end: '09:15' })
  })
  it('keeps only exposure actions that save more than 0.05 cigarettes', () => {
    for (const member of [riya, aarav, dadi, kabir]) {
      for (const a of candidateActions(member, rooms, context)) {
        if (a.impact.exposureQuantified) expect(a.impact.deltaCig).toBeLessThanOrEqual(-0.1)
      }
    }
  })
  it('gives no commute actions to someone who does not commute', () => {
    expect(ids(aarav).some(id => id.startsWith('commute_') || id === 'mask_n95_commute')).toBe(false)
  })
  it('moves outdoor time into the least-bad window and offers doing it indoors', () => {
    const eveningSpike = delhiDay.map((v, h) => (h === 17 ? 320 : h === 14 ? 50 : v))
    const spike = { hourlyOutdoorPm25: eveningSpike }
    const move = candidateActions(aarav, rooms, spike).find(a => a.id === 'outdoor_to_window')
    expect(move).toMatchObject({
      label: 'Move the 17:00 outdoor play to 14:00-16:00',
      when: { start: '14:00', end: '15:00' },
    })
    expect(ids(kabir)).toContain('outdoor_to_indoor')
    const later = candidateActions(aarav, rooms, { ...spike, fromHour: 18 }).find(a => a.id === 'outdoor_to_window')
    expect((later?.when?.start ?? '18:00') >= '18:00').toBe(true)
  })
  it('a small move in an already-similar hour is filtered out', () => {
    // 17:00 (112) → 14:00 (96) saves ~0.01 cigarettes: below the 0.05 cut.
    expect(ids(aarav)).not.toContain('outdoor_to_window')
  })
  it('different members get different top moves', () => {
    const top = [riya, aarav, dadi, kabir].map(m => ids(m)[0])
    expect(new Set(top).size).toBeGreaterThan(1)
  })
  it("runs the purifier at night only in the member's own bedroom, and only if it has one", () => {
    expect(candidateActions(riya, rooms, context).find(a => a.id === 'purifier_bedroom_night')?.label).toBe(
      'Run the purifier in Bedroom 21:00-07:00',
    )
    expect(ids(dadi)).not.toContain('purifier_bedroom_night') // she sleeps in "Dadi's room", which has none
    expect(
      ids(
        riya,
        rooms.filter(r => r.purifierCadr === null),
      ),
    ).not.toContain('purifier_bedroom_night')
  })
  it('shuts windows in the worst hours and airs the home in the cleanest one', () => {
    const morningPeak = delhiDay.map((v, h) => (h >= 9 && h <= 12 ? 400 : v))
    expect(ids(dadi, rooms, { hourlyOutdoorPm25: morningPeak })).toContain('windows_closed_peak')
    expect(ids(dadi)).toContain('ventilate_in_window')
    expect(ids(dadi, [])).not.toContain('ventilate_in_window')
  })
  it('shifts a commute toward cleaner hours', () => {
    const cleanEarly = delhiDay.map((v, h) => (h === 7 ? 60 : v))
    const shift = candidateActions(riya, rooms, { hourlyOutdoorPm25: cleanEarly }).find(
      a => a.id === 'commute_shift_earlier',
    )
    expect(shift?.label).toMatch(/^Leave at 07:(30|00) instead of 08:30$/)
  })
  it('adds CO₂-only actions for car commuters as qualitative, not quantified', () => {
    const car = { ...riya, commuteMode: 'car_open' as const }
    const carpool = candidateActions(car, rooms, context).find(a => a.id === 'carpool')
    expect(carpool?.impact).toEqual({
      deltaCig: null,
      deltaPct: null,
      deltaUg: null,
      exposureQuantified: false,
      co2Mode: 'qualitative',
      deltaCo2g: null,
      co2Direction: 'lower',
    })
    expect(ids(car)).toContain('combine_trips')
    expect(ids(riya)).not.toContain('carpool')
  })
})

describe('What-If helpers', () => {
  it('actions compose, and an action that does not apply changes nothing', () => {
    const base = baseScenario(riya)
    const metro = applyAction(base, 'commute_metro', rooms, context)
    const both = applyAction(metro, 'mask_n95_commute', rooms, context)
    const cig = (s: typeof base) => evaluate(s, rooms, context).cigarettes
    expect(cig(both)).toBeLessThan(cig(metro))
    expect(cig(metro)).toBeLessThan(cig(base))
    expect(applyAction(base, 'outdoor_to_indoor', rooms, context)).toBe(base)
    expect(applyAction(base, 'wet_mop', rooms, context)).toBe(base)
  })
  it('impactBetween rounds for display and handles a zero base', () => {
    const impact = impactBetween(
      { twa: 100, cigarettes: 4, inhaledUg: 2000 },
      { twa: 80, cigarettes: 3.26, inhaledUg: 1634 },
    )
    expect(impact).toEqual({
      deltaCig: -0.7,
      deltaPct: -19,
      deltaUg: -370,
      exposureQuantified: true,
      co2Mode: 'none',
      deltaCo2g: null,
      co2Direction: null,
    })
    expect(
      impactBetween({ twa: 0, cigarettes: 0, inhaledUg: 0 }, { twa: 0, cigarettes: 0, inhaledUg: 0 }).deltaPct,
    ).toBe(0)
  })
})

describe('householdActions', () => {
  it('suggests source-specific indoor tips, not quantified', () => {
    expect(householdActions({ indoorSources: ['incense'], cookingFuel: 'lpg_png' }).map(a => a.id)).toEqual([
      'wet_mop',
      'no_incense',
    ])
    const all = householdActions({ indoorSources: ['incense', 'mosquito_coil', 'smoking'], cookingFuel: 'biomass' })
    expect(all.map(a => a.id)).toEqual(['wet_mop', 'no_incense', 'no_mosquito_coil', 'kitchen_exhaust'])
    expect(all.every(a => !a.impact.exposureQuantified && a.impact.co2Mode === 'none')).toBe(true)
  })
})
