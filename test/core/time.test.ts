import { describe, expect, it } from 'vitest'
import {
  clockIst,
  formatClock,
  fromMinutes,
  hourClock,
  hourIst,
  parseCpcbLastUpdate,
  slotOf,
  slotOfHour,
  todayIst,
  toMinutes,
} from '../../lib/core/time'

// 00:30 IST on 29 Nov is still 28 Nov in UTC; 23:30 IST is 18:00 UTC the same day.
const justAfterMidnight = new Date('2026-11-28T19:00:00Z')
const lateEvening = new Date('2026-11-29T18:00:00Z')

describe('IST dates and slots', () => {
  it('00:30 IST belongs to the new IST day and the morning slot', () => {
    expect(todayIst(justAfterMidnight)).toBe('2026-11-29')
    expect(hourIst(justAfterMidnight)).toBe(0)
    expect(clockIst(justAfterMidnight)).toBe('00:30')
    expect(slotOf(justAfterMidnight)).toBe('morning')
  })
  it('23:30 IST is the same IST day and the evening slot', () => {
    expect(todayIst(lateEvening)).toBe('2026-11-29')
    expect(hourIst(lateEvening)).toBe(23)
    expect(clockIst(lateEvening)).toBe('23:30')
    expect(slotOf(lateEvening)).toBe('evening')
  })
  it('slot boundaries at 12:00 and 17:00', () => {
    expect([0, 11, 12, 16, 17, 23].map(slotOfHour)).toEqual([
      'morning',
      'morning',
      'afternoon',
      'afternoon',
      'evening',
      'evening',
    ])
  })
})

describe('parseCpcbLastUpdate', () => {
  it('reads DD-MM-YYYY HH:mm:ss as IST', () => {
    const iso = parseCpcbLastUpdate('29-11-2026 14:00:00')
    expect(iso).toBe('2026-11-29T14:00:00+05:30')
    expect(new Date(iso ?? '').toISOString()).toBe('2026-11-29T08:30:00.000Z')
  })
  it('also reads YYYY-MM-DD and a missing seconds field', () => {
    expect(parseCpcbLastUpdate('2026-11-29 09:05')).toBe('2026-11-29T09:05:00+05:30')
  })
  it('rejects NA, garbage and impossible dates', () => {
    expect(parseCpcbLastUpdate('NA')).toBeNull()
    expect(parseCpcbLastUpdate('31-02-2026 10:00:00')).toBeNull()
    expect(parseCpcbLastUpdate('29-11-2026 25:00:00')).toBeNull()
  })
})

describe('clocks', () => {
  it('formats English clocks with am/pm', () => {
    expect(['08:30', '14:00', '00:15', '12:00', '24:00'].map(c => formatClock(c, 'en'))).toEqual([
      '8:30 am',
      '2:00 pm',
      '12:15 am',
      '12:00 pm',
      '12:00 am',
    ])
  })
  it('formats Hindi clocks with a part of day and ASCII digits', () => {
    const hindi = ['02:00', '08:30', '14:00', '17:45', '21:00'].map(c => formatClock(c, 'hi'))
    expect(hindi).toEqual(['रात 2:00 बजे', 'सुबह 8:30 बजे', 'दोपहर 2:00 बजे', 'शाम 5:45 बजे', 'रात 9:00 बजे'])
    expect(hindi.join(' ')).not.toMatch(/[०-९]/)
  })
  it('converts between clock strings and minutes', () => {
    expect(toMinutes('00:00')).toBe(0)
    expect(toMinutes('24:00')).toBe(1440)
    expect(() => toMinutes('24:30')).toThrow(RangeError)
    expect(() => toMinutes('7:5')).toThrow(RangeError)
    expect(fromMinutes(-30)).toBe('23:30')
    expect(fromMinutes(1440)).toBe('00:00')
    expect(fromMinutes(1440, true)).toBe('24:00')
    expect(hourClock(7)).toBe('07:00')
  })
})
