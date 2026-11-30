import { describe, expect, it } from 'vitest'
import { carpoolCo2, co2Effect, commuteCo2, commuteKm, modeSwitchCo2 } from '../../lib/core/emissions'
import { riya } from './fixtures'

describe('commute distance and CO₂', () => {
  it('uses entered km, else minutes × default speed', () => {
    expect(commuteKm({ ...riya, commuteKm: 8 })).toBe(8)
    expect(commuteKm(riya)).toBeCloseTo((45 * 18) / 60, 9)
    expect(commuteKm({ ...riya, commuteMode: 'none' })).toBe(0)
    expect(commuteKm({ ...riya, commuteMinutes: null })).toBe(0)
    expect(commuteCo2('car_ac', 10)).toBe(1000)
  })
})

describe('co2Mode', () => {
  it("'number' only with verified factors", () => {
    expect(co2Effect(-412.4, true)).toEqual({ co2Mode: 'number', deltaCo2g: -412, co2Direction: null })
  })
  it("'qualitative' with both directions while unverified", () => {
    expect(co2Effect(-400, false)).toEqual({ co2Mode: 'qualitative', deltaCo2g: null, co2Direction: 'lower' })
    expect(co2Effect(250, false)).toEqual({ co2Mode: 'qualitative', deltaCo2g: null, co2Direction: 'higher' })
  })
  it("'none' when nothing changes", () => {
    expect(co2Effect(0, true)).toEqual({ co2Mode: 'none', deltaCo2g: null, co2Direction: null })
    expect(co2Effect(Number.NaN, false).co2Mode).toBe('none')
  })
  it('mode switches carry the direction of the placeholder factors', () => {
    expect(modeSwitchCo2(riya, 'metro')).toMatchObject({ co2Mode: 'qualitative', co2Direction: 'lower' })
    expect(modeSwitchCo2(riya, 'car_ac')).toMatchObject({ co2Mode: 'qualitative', co2Direction: 'higher' })
    expect(modeSwitchCo2({ ...riya, commuteMode: 'walk' }, 'cycle').co2Mode).toBe('none')
  })
  it('carpooling lowers a car commute', () => {
    expect(carpoolCo2({ ...riya, commuteMode: 'car_ac' })).toMatchObject({
      co2Mode: 'qualitative',
      co2Direction: 'lower',
    })
  })
})
