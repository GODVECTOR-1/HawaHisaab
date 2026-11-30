import { describe, expect, it } from 'vitest'
import { nearest, type Station } from '../../lib/server/cpcb'

const at = (name: string, lat: number, sub: Station['sub']): Station => ({
  name,
  city: 'Bengaluru',
  lat,
  lon: 77.59,
  observedAt: '2026-11-29T11:00:00+05:30',
  sub,
})

describe('nearest', () => {
  // Live case (29 Nov): Bengaluru's closest station (City Railway Station, 2.7 km) reported one pollutant and no PM,
  // so the city fell back to Open-Meteo although Jayanagar (5.5 km) had all seven.
  it('skips a closer station that cannot give an AQI and uses the next valid one', () => {
    const index = {
      observedAt: '2026-11-29T11:00:00+05:30',
      stations: [at('No PM', 12.98, { no2: 20 }), at('Valid', 13.02, { pm25: 118, pm10: 87, no2: 30 })],
    }
    expect(nearest(index, 12.97, 77.59)?.station.name).toBe('Valid')
  })

  it('returns null when no station within 50 km can give an AQI', () => {
    const index = {
      observedAt: '2026-11-29T11:00:00+05:30',
      stations: [at('No PM', 12.98, { no2: 20, so2: 5, o3: 30 })],
    }
    expect(nearest(index, 12.97, 77.59)).toBeNull()
  })
})
