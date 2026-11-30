import { describe, expect, it } from 'vitest'
import { conditionOf, mix, skyLook } from '../lib/weather'

describe('conditionOf (WMO weather_code → sky)', () => {
  it.each([
    [0, 'clear'],
    [2, 'partly'],
    [3, 'overcast'],
    [45, 'fog'],
    [53, 'drizzle'],
    [63, 'rain'],
    [81, 'rain'],
    [73, 'snow'],
    [86, 'snow'],
    [95, 'storm'],
    [10, 'partly'], // an unlisted code falls back to a mild sky
  ] as const)('%i → %s', (code, condition) => {
    expect(conditionOf(code)).toBe(condition)
  })
})

describe('mix', () => {
  it('blends two colours, clamps t at 1 and keeps an alpha suffix on the first', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(mix('#000000', '#ffffff', 3)).toBe('#ffffff')
    expect(mix('#00000080', '#ffffff', 0)).toBe('#00000080')
  })
})

describe('skyLook', () => {
  it('a sunny day is the same sky whatever the air', () => {
    expect(skyLook('clear', true, 'severe')).toBe(skyLook('clear', true, 'good'))
  })

  it('bad air smears an overcast day toward smog and thins the cirrus', () => {
    const clean = skyLook('overcast', true, 'good')
    const smog = skyLook('overcast', true, 'severe')
    expect(smog.zenith).not.toBe(clean.zenith)
    expect(smog.cirrus).toBeLessThanOrEqual(clean.cirrus)
  })

  it('night is dark, and smog dims the stars (never below 15%)', () => {
    for (const condition of ['clear', 'rain', 'fog'] as const) {
      const clean = skyLook(condition, false, 'good')
      const smog = skyLook(condition, false, 'severe')
      expect(clean.dark).toBe(true)
      expect(smog.stars).toBeLessThanOrEqual(clean.stars)
      expect(smog.stars).toBeGreaterThanOrEqual(clean.stars * 0.15)
    }
  })
})
