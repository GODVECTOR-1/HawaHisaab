import { describe, expect, it } from 'vitest'
import { buildDay, computeDay, okLimit, roundCig, sensitivity, toBudget, type Block } from '../../lib/core/dose'
import type { MemberDraft } from '../../lib/core/schemas'
import { aarav, delhiDay, flat, riya } from './fixtures'

const allDayIndoors: Block[] = [{ start: '00:00', end: '24:00', place: 'home', activity: 'sedentary', roomId: 'r1' }]
const at120 = { r1: flat(120) }

describe('SCIENCE §2 fixture', () => {
  it('an adult indoors at 120 µg/m³ for 24 h → TWA 120 → 5.5 cigarettes', () => {
    const day = computeDay(allDayIndoors, flat(200), at120, '18_59')
    expect(day.twa).toBeCloseTo(120, 9)
    expect(roundCig(day.cigarettes)).toBe(5.5)
    expect(day.inhaledUg).toBeCloseTo(120 * 0.25 * 24, 6)
  })
  it("a small child's lower breathing rate gives fewer µg but the same TWA", () => {
    const adult = computeDay(allDayIndoors, flat(200), at120, '18_59')
    const child = computeDay(allDayIndoors, flat(200), at120, '0_4')
    expect(child.twa).toBeCloseTo(adult.twa, 9)
    expect(child.cigarettes).toBeCloseTo(adult.cigarettes, 9)
    expect(child.inhaledUg).toBeLessThan(adult.inhaledUg)
  })
})

describe('computeDay', () => {
  it('metro beats auto for the same commute', () => {
    const exposure = (commuteMode: MemberDraft['commuteMode']) =>
      computeDay(buildDay({ ...riya, commuteMode }), delhiDay, {}, '18_59').cigarettes
    expect(exposure('metro')).toBeLessThan(exposure('auto'))
    expect(exposure('car_ac')).toBeLessThan(exposure('metro'))
  })
  it('a block crossing midnight equals the same time split at midnight', () => {
    const rest = (start: string, end: string): Block => ({ start, end, place: 'home', activity: 'sedentary' })
    const crossing = computeDay(
      [{ ...rest('22:00', '06:00'), activity: 'sleep' }, rest('06:00', '22:00')],
      delhiDay,
      {},
      '18_59',
    )
    const split = computeDay(
      [
        { ...rest('00:00', '06:00'), activity: 'sleep' },
        rest('06:00', '22:00'),
        { ...rest('22:00', '24:00'), activity: 'sleep' },
      ],
      delhiDay,
      {},
      '18_59',
    )
    expect(crossing.cigarettes).toBeCloseTo(split.cigarettes, 9)
    expect(crossing.inhaledUg).toBeCloseTo(split.inhaledUg, 9)
    expect(crossing.perBlock[0]?.hours).toBe(8)
  })
  it('home without room data uses the closed-window steady state P·a/(a+k)', () => {
    const day = computeDay(
      [{ start: '00:00', end: '24:00', place: 'home', activity: 'sedentary' }],
      flat(140),
      {},
      '18_59',
    )
    expect(day.twa).toBeCloseTo((140 * 0.8 * 0.5) / 0.7, 9)
  })
  it('so far accrues through the day and ends at the projection', () => {
    const day = computeDay(allDayIndoors, flat(200), at120, '18_59')
    expect(day.soFar(0).cigarettes).toBe(0)
    expect(day.soFar(12).cigarettes).toBeCloseTo(day.cigarettes / 2, 9)
    expect(day.soFar(12).twa).toBeCloseTo(120, 9)
    expect(day.soFar(30)).toEqual({ twa: day.twa, cigarettes: day.cigarettes, inhaledUg: day.inhaledUg })
  })
  it('per-block cigarettes add up to the day', () => {
    const day = computeDay(buildDay(riya), delhiDay, {}, '18_59')
    expect(day.perBlock.reduce((sum, b) => sum + b.cigarettes, 0)).toBeCloseTo(day.cigarettes, 9)
  })
  it('needs 24 hourly values', () => {
    expect(() => computeDay(allDayIndoors, [1, 2], {}, '18_59')).toThrow(RangeError)
  })
})

describe('buildDay', () => {
  it('a member with no detail sleeps 22:00–06:00 and is home otherwise', () => {
    const day = buildDay({ ...aarav, activity: 'none', daytimeIndoors: 'home' }, { bedroomId: 'r1' })
    expect(day.map(b => `${b.start}-${b.end} ${b.activity}`)).toEqual([
      '00:00-06:00 sleep',
      '06:00-22:00 sedentary',
      '22:00-24:00 sleep',
    ])
    expect(day[0]?.roomId).toBe('r1')
  })
  it('a commuter rides out, works, and rides back', () => {
    const day = buildDay(riya, { maskCommute: true })
    expect(day.filter(b => b.place !== 'home').map(b => `${b.start}-${b.end} ${b.place}`)).toEqual([
      '08:30-09:15 auto',
      '09:15-18:15 office',
      '18:15-19:00 auto',
    ])
    expect(day.find(b => b.place === 'auto')?.filter).toBe(0.5)
  })
  it('a school child plays outside after school', () => {
    const outside = buildDay(aarav).filter(b => b.place !== 'home')
    expect(outside.map(b => `${b.start}-${b.end} ${b.place} ${b.activity}`)).toEqual([
      '08:00-14:00 office sedentary',
      '17:00-18:00 outdoor moderate',
    ])
  })
  it('a late commute wraps past midnight and covers the whole day', () => {
    const day = buildDay({
      ...riya,
      commuteStart: '23:30',
      commuteMinutes: 60,
      daytimeIndoors: 'home',
      commuteMode: 'walk',
    })
    expect(day[0]).toMatchObject({ start: '00:00', end: '00:30', place: 'roadside', activity: 'moderate' })
    expect(day[day.length - 1]).toMatchObject({ start: '23:30', end: '24:00', place: 'roadside' })
    expect(computeDay(day, delhiDay, {}, '18_59').perBlock.reduce((sum, b) => sum + b.hours, 0)).toBeCloseTo(24, 9)
  })
})

describe('sensitivity and thresholds', () => {
  it('adds conditions to the age base and caps at 2.5', () => {
    expect(sensitivity({ ageGroup: '60_plus', conditions: ['asthma_copd'] })).toBeCloseTo(1.9, 9)
    expect(sensitivity({ ageGroup: '0_4', conditions: ['asthma_copd', 'heart', 'pregnancy'] })).toBe(2.5)
    expect(sensitivity({ ageGroup: '18_59', conditions: ['heart', 'heart'] })).toBe(1.5)
  })
  it('okLimit = max(15, 60 / s)', () => {
    expect(okLimit({ ageGroup: '18_59', conditions: [] })).toBe(60)
    expect(okLimit({ ageGroup: '0_4', conditions: ['asthma_copd', 'heart'] })).toBe(24)
  })
  it('budgets round for display and never show −0', () => {
    expect(toBudget({ cigarettes: 5.4545, inhaledUg: 724, twa: 120.4 })).toEqual({
      cigToday: 5.5,
      ugToday: 720,
      twa: 120,
    })
    expect(Object.is(roundCig(-0.04), 0)).toBe(true)
  })
})
