import { describe, expect, it } from 'vitest'
import { locateInIndia, round2 } from '../../app/onboarding/_lib/locate'

const geo = (outcome: { lat: number; lon: number } | 'error') =>
  ({
    getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback) =>
      outcome === 'error'
        ? fail({} as GeolocationPositionError)
        : ok({ coords: { latitude: outcome.lat, longitude: outcome.lon } } as GeolocationPosition),
  }) as unknown as Geolocation

describe('locateInIndia', () => {
  it('rounds an Indian fix to two decimals (about 1 km)', async () => {
    expect(await locateInIndia(geo({ lat: 28.61394, lon: 77.20902 }))).toEqual({ lat: 28.61, lon: 77.21 })
  })

  it('refuses a fix outside India, a refusal and a browser without geolocation', async () => {
    expect(await locateInIndia(geo({ lat: 51.5, lon: -0.12 }))).toBe('outside')
    expect(await locateInIndia(geo('error'))).toBe('denied')
    expect(await locateInIndia(undefined)).toBe('denied')
  })

  it('round2 keeps two decimals', () => {
    expect(round2(12.345)).toBe(12.35)
  })
})
