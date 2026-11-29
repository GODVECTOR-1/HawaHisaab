import { describe, expect, it } from 'vitest'
import { adjustOutlook, cleanWindows, hourRanges, scaleFactor, trailingMean, worstHours } from '../../lib/core/forecast'
import { delhiDay, flat } from './fixtures'

describe('scaleFactor', () => {
  it('is CPCB / Open-Meteo, clamped to 0.5–3', () => {
    expect(scaleFactor(200, 100)).toBe(2)
    expect(scaleFactor(500, 100)).toBe(3)
    expect(scaleFactor(10, 100)).toBe(0.5)
  })
  it('is 1 without a usable pair', () => {
    expect(scaleFactor(null, 100)).toBe(1)
    expect(scaleFactor(120, 0)).toBe(1)
    expect(scaleFactor(120, null)).toBe(1)
  })
  it('compares against the mean of the past 24 hourly values', () => {
    const series = [...flat(50), ...flat(100)]
    expect(trailingMean(series, 47)).toBe(100)
    expect(trailingMean(series, 35)).toBe(75)
    expect(trailingMean([Number.NaN], 0)).toBeNull()
  })
})

describe('adjustOutlook', () => {
  it('applies r0 fully now and before, then fades with e^(−Δh/12)', () => {
    const adjusted = adjustOutlook(flat(100), 2, 6)
    expect(adjusted[0]).toBe(200)
    expect(adjusted[6]).toBe(200)
    expect(adjusted[18]).toBeCloseTo(100 * (1 + Math.exp(-1)), 9)
    expect(adjustOutlook(flat(100), 1, 6)).toEqual(flat(100))
  })
})

describe('cleanWindows', () => {
  const day = delhiDay.map((v, h) => (h >= 13 && h <= 15 ? 25 : h === 20 ? 28 : v))

  it('returns the best 2 runs at or under the limit, by mean', () => {
    expect(cleanWindows(day, 30)).toEqual([
      { start: '13:00', end: '16:00', meanPm25: 25, leastBad: false },
      { start: '20:00', end: '21:00', meanPm25: 28, leastBad: false },
    ])
  })
  it('falls back to the lowest 2-hour "least-bad" window', () => {
    expect(cleanWindows(delhiDay, 30)).toEqual([{ start: '14:00', end: '16:00', meanPm25: 98, leastBad: true }])
  })
  it('only looks from `from` on, and handles a 1-hour or empty range', () => {
    expect(cleanWindows(day, 30, 16)).toEqual([{ start: '20:00', end: '21:00', meanPm25: 28, leastBad: false }])
    expect(cleanWindows(delhiDay, 30, 21)).toEqual([{ start: '21:00', end: '22:00', meanPm25: 218, leastBad: true }])
    expect(cleanWindows(delhiDay, 30, 22)).toEqual([])
  })
})

describe('worst hours', () => {
  it('picks the n dirtiest hours in time order and merges them into ranges', () => {
    const hours = worstHours(delhiDay)
    expect(hours).toEqual([1, 2, 3, 22])
    expect(hourRanges(hours)).toEqual(['01:00-04:00', '22:00-23:00'])
  })
})
