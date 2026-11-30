import { describe, expect, it } from 'vitest'
import { CADR_PRESETS } from '../../lib/core/constants'
import {
  bestVentilationHour,
  minutesToSafe,
  roomHourly,
  roomState,
  ventilateNow,
  type RoomInput,
} from '../../lib/core/indoor'
import { delhiDay, flat } from './fixtures'

// SCIENCE §4 fixture: 12 m² bedroom (V = 36 m³), windows closed, medium purifier (Q = 250 × 0.8 = 200 m³/h).
const bedroom: RoomInput = {
  areaM2: 12,
  heightM: 3,
  purifierCadr: CADR_PRESETS.value.medium,
  windowHabit: 'mostly_closed',
}
const noPurifier: RoomInput = { ...bedroom, purifierCadr: null }
const all = Array.from({ length: 24 }, (_, h) => h)

describe('minutesToSafe', () => {
  it('the §4 bedroom goes from 150 to 30 µg/m³ in about 20 minutes', () => {
    expect(minutesToSafe(bedroom, 150, 200)).toBe(20)
  })
  it('is null when the steady state stays above the target (no purifier at 200 outside)', () => {
    expect(minutesToSafe(noPurifier, 150, 200)).toBeNull()
  })
  it('is 0 when the room is already safe, and finite without a purifier when outside is clean', () => {
    expect(minutesToSafe(bedroom, 25, 200)).toBe(0)
    // λ = 0.7, C_ss = 0.4·40/0.7 ≈ 22.9 → t = ln(57.1/7.1)/0.7 h ≈ 178 min
    expect(minutesToSafe(noPurifier, 80, 40)).toBe(178)
  })
})

describe('roomHourly', () => {
  it('a purifier pulls the room to C_ss = P·a·C_out / λ ≈ 12.8 µg/m³', () => {
    const withPurifier = roomHourly(bedroom, flat(200), { purifierOnHours: all })
    expect(withPurifier[12]).toBeCloseTo((0.8 * 0.5 * 200) / (0.5 + 0.2 + 200 / 36), 6)
    const without = roomHourly(bedroom, flat(200))
    withPurifier.forEach((c, h) => expect(c).toBeLessThan(without[h] ?? 0))
  })
  it('open windows raise indoor toward outdoor', () => {
    const series = roomHourly({ ...noPurifier, windowHabit: 'open_morning' }, flat(200))
    expect(series[8]).toBeGreaterThan(series[5] ?? 0)
    expect(series[8]).toBeLessThan(200)
    expect(series[12]).toBeLessThan(series[9] ?? 0)
  })
  it('explicit window hours override the habit; 30 minutes open sits between closed and open', () => {
    const open = roomHourly(noPurifier, flat(200), { windowOpenHours: [14] })[14] ?? 0
    const half = roomHourly(noPurifier, flat(200), { windowOpenHours: [], ventilateHour: 14 })[14] ?? 0
    const shut = roomHourly(noPurifier, flat(200), { windowOpenHours: [] })[14] ?? 0
    expect(half).toBeGreaterThan(shut)
    expect(half).toBeLessThan(open)
  })
  it('needs 24 hourly values', () => {
    expect(() => roomHourly(bedroom, [1])).toThrow(RangeError)
  })
})

describe('ventilation', () => {
  it('ventilate only while outside is cleaner than inside', () => {
    expect(ventilateNow(100, 60)).toBe(true)
    expect(ventilateNow(60, 100)).toBe(false)
  })
  it('best hour is the cleanest one in 06–22', () => {
    expect(bestVentilationHour(delhiDay)).toBe(14)
    expect(bestVentilationHour(delhiDay, 16)).toBe(16)
    expect(bestVentilationHour(delhiDay, 22)).toBeNull()
  })
})

describe('roomState', () => {
  it('builds the indoor card for now', () => {
    const state = roomState(bedroom, delhiDay, 9, { purifierOnHours: [] })
    expect(state.band).toBe('poor')
    expect(state.minutesToSafe).toBeGreaterThan(0)
    expect(state.ventilateNow).toBe(false)
    expect(state.bestVentilationHour).toBe(14)
    expect(roomState(bedroom, delhiDay, 23).bestVentilationHour).toBeNull()
  })
})
