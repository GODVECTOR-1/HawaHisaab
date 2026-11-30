import { describe, expect, it } from 'vitest'
import {
  aqiFromSubIndices,
  bandFromAqi,
  bandFromPm25,
  computeAqi,
  concentrationFromSubIndex,
  subIndex,
} from '../../lib/core/aqi'

describe('SCIENCE §1 fixtures', () => {
  it('PM2.5 45 → sub-index 75 (Satisfactory)', () => {
    expect(subIndex('pm25', 45)).toBe(75)
    expect(bandFromAqi(75)).toBe('satisfactory')
  })
  it('PM2.5 180 → 300 + (60/130)×100 ≈ 346 (Very Poor)', () => {
    expect(subIndex('pm25', 180)).toBeCloseTo(300 + (60 / 130) * 100, 6)
    expect(bandFromAqi(346)).toBe('very_poor')
  })
  it('PM10 300, PM2.5 100, NO2 50 → AQI 250 (Poor), dominant PM10', () => {
    const result = computeAqi({ pm10: 300, pm25: 100, no2: 50 })
    expect(result).toEqual({ aqi: 250, band: 'poor', dominant: 'pm10', subIndices: { pm10: 250, pm25: 233, no2: 63 } })
  })
  it('only PM2.5 + NO2 → aqi null, PM2.5 band', () => {
    expect(computeAqi({ pm25: 45, no2: 50 })).toMatchObject({ aqi: null, band: 'satisfactory', dominant: null })
  })
})

describe('validity rule and bad input', () => {
  it('empty input → no AQI, no band', () => {
    expect(computeAqi({})).toEqual({ aqi: null, band: null, dominant: null, subIndices: {} })
  })
  it('ignores NA (NaN), negative and null values', () => {
    const result = computeAqi({ pm25: 45, pm10: Number.NaN, no2: -5, o3: null, so2: 20 })
    expect(result.subIndices).toEqual({ pm25: 75, so2: 25 })
    expect(result.aqi).toBeNull()
    expect(subIndex('pm25', undefined)).toBeNull()
  })
  it('three pollutants without PM2.5 or PM10 are not enough', () => {
    expect(computeAqi({ no2: 50, o3: 60, so2: 30 }).aqi).toBeNull()
    expect(computeAqi({ no2: 50, o3: 60, so2: 30 }).band).toBeNull()
  })
  it('three pollutants with PM10 but no PM2.5 are valid', () => {
    expect(computeAqi({ pm10: 120, no2: 50, so2: 30 })).toMatchObject({ aqi: 113, band: 'moderate', dominant: 'pm10' })
  })
})

describe('bands and boundaries', () => {
  it('PM2.5 band edges 30, 60, 250 belong to the lower band', () => {
    expect(bandFromPm25(30)).toBe('good')
    expect(bandFromPm25(30.5)).toBe('satisfactory')
    expect(bandFromPm25(60)).toBe('satisfactory')
    expect(bandFromPm25(90)).toBe('moderate')
    expect(bandFromPm25(120)).toBe('poor')
    expect(bandFromPm25(250)).toBe('very_poor')
    expect(bandFromPm25(250.1)).toBe('severe')
  })
  it('AQI bands', () => {
    expect([0, 50, 51, 100, 101, 200, 201, 300, 301, 400, 401, 500].map(bandFromAqi)).toEqual([
      'good',
      'good',
      'satisfactory',
      'satisfactory',
      'moderate',
      'moderate',
      'poor',
      'poor',
      'very_poor',
      'very_poor',
      'severe',
      'severe',
    ])
  })
  it('continuous ranges leave no gap at 30.5', () => {
    expect(subIndex('pm25', 30.5)).toBeCloseTo(50 + (50 / 30) * 0.5, 6)
  })
})

describe('Severe band', () => {
  it('PM2.5 interpolates 250→380 onto 400→500', () => {
    expect(subIndex('pm25', 315)).toBeCloseTo(450, 6)
    expect(subIndex('pm10', 470)).toBeCloseTo(450, 6)
  })
  it('extreme PM2.5 900 → 500', () => {
    expect(subIndex('pm25', 900)).toBe(500)
    expect(computeAqi({ pm25: 900, pm10: 600, no2: 500 })).toMatchObject({ aqi: 500, band: 'severe', dominant: 'pm25' })
  })
  it('other pollutants clamp to 401 above their Severe lower bound', () => {
    expect(subIndex('no2', 400)).toBe(400)
    expect(subIndex('no2', 1000)).toBe(401)
    expect(subIndex('co', 50)).toBe(401)
  })
})

describe('CPCB feed sub-indices', () => {
  it('concentrationFromSubIndex inverts subIndex, including the PM2.5 Severe range', () => {
    for (const c of [0, 12, 30, 45, 117.3, 180, 250, 300, 380])
      expect(concentrationFromSubIndex('pm25', subIndex('pm25', c))).toBeCloseTo(c, 6)
    expect(concentrationFromSubIndex('pm10', 254)).toBeCloseTo(304)
    expect(concentrationFromSubIndex('co', 90)).toBeCloseTo(1.8)
  })

  it('concentrationFromSubIndex is null for missing values and past the table', () => {
    expect(concentrationFromSubIndex('pm25', null)).toBeNull()
    expect(concentrationFromSubIndex('pm25', -1)).toBeNull()
    expect(concentrationFromSubIndex('pm25', 501)).toBeNull()
    expect(concentrationFromSubIndex('co', 450)).toBeNull()
  })

  it('aqiFromSubIndices: a feed station (Anand Vihar, 29 Nov 2026) → AQI 291, dominant PM2.5', () => {
    const indices = { pm10: 254, o3: 1, nh3: 7, so2: 78, pm25: 291, no2: 47, co: 90 }
    expect(aqiFromSubIndices(indices, concentrationFromSubIndex('pm25', 291))).toMatchObject({
      aqi: 291,
      band: 'poor',
      dominant: 'pm25',
    })
  })

  it('aqiFromSubIndices applies the validity rule and falls back to the PM2.5 band', () => {
    expect(aqiFromSubIndices({ pm25: 120, no2: 40 }, 72)).toEqual({
      aqi: null,
      band: 'moderate',
      dominant: null,
      subIndices: { pm25: 120, no2: 40 },
    })
    expect(aqiFromSubIndices({ no2: 40, co: 20, so2: 10 }, null)).toMatchObject({ aqi: null, band: null })
  })
})
