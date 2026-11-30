import { readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AirResponse } from '../../lib/core/schemas'

// Upstreams are replaced with bodies recorded from live calls (test/fixtures): CPCB on 29 Nov 2026 11:00 IST
// (C-1), Open-Meteo for 28.6, 77.3 from 28 Nov 00:00 to 30 Nov 23:00 IST.
const fixture = (name: string): unknown => JSON.parse(readFileSync(`test/fixtures/${name}`, 'utf8'))
const cpcbPages = fixture('cpcb-sample.json') as unknown[]
const omAir = fixture('openmeteo-air.json')
const omWeather = fixture('openmeteo-weather.json')
const omGeo = fixture('openmeteo-geocode.json')

const KEY = 'test-data-gov-key-0123456789'
const env = vi.hoisted(() => ({
  DATA_GOV_IN_API_KEY: '',
  CPCB_RESOURCE_ID: '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69',
  cpcbConfigured: true,
}))
vi.mock('../../lib/env', () => ({ env }))
const after = vi.hoisted(() => vi.fn<(task: Promise<unknown>) => void>())
vi.mock('next/server', async importOriginal => ({ ...(await importOriginal<typeof import('next/server')>()), after }))
// unstable_cache as Vercel runs it: serve the last good value and revalidate in the background; a throw keeps the old one.
vi.mock('next/cache', () => ({
  unstable_cache: <T>(fn: () => Promise<T>) => {
    let last: T | undefined
    let pending: Promise<T> | undefined
    const run = () =>
      (pending ??= fn()
        .then(v => ((last = v), v))
        .finally(() => (pending = undefined)))
    return async () => {
      if (last === undefined) return run()
      run().catch(() => undefined)
      return last
    }
  },
}))

type Mode = 'ok' | 'down' | 'error' | 'empty' | 'slow'
const upstream: { cpcb: Mode; om: Mode; weather: Mode; geo: Mode } = { cpcb: 'ok', om: 'ok', weather: 'ok', geo: 'ok' }
const fetchMock = vi.fn(async (input: string | URL | Request): Promise<Response> => {
  const url = new URL(String(input))
  const mode =
    {
      'api.data.gov.in': upstream.cpcb,
      'air-quality-api.open-meteo.com': upstream.om,
      'api.open-meteo.com': upstream.weather,
    }[url.hostname] ?? upstream.geo
  if (mode === 'down') throw new TypeError('fetch failed')
  if (mode === 'error') return new Response('<html>Bad Gateway</html>', { status: 503 })
  if (mode === 'empty') return Response.json({ total: 0, records: [] })
  if (mode === 'slow') await new Promise(resolve => setTimeout(resolve, 5000))
  if (url.hostname === 'api.data.gov.in') return Response.json(cpcbPages[Number(url.searchParams.get('offset')) / 1000])
  return Response.json(
    { 'air-quality-api.open-meteo.com': omAir, 'api.open-meteo.com': omWeather }[url.hostname] ?? omGeo,
  )
})

let ip = 0
const request = (path: string) =>
  new NextRequest(`http://localhost${path}`, { headers: { 'x-real-ip': `198.51.100.${++ip}` } })
async function air(query = 'lat=28.65&lon=77.32') {
  const { GET } = await import('../../app/api/air/route')
  const res = await GET(request(`/api/air?${query}`))
  return { res, body: res.ok ? AirResponse.parse(await res.json()) : await res.json() }
}
const at = (ist: string) => vi.setSystemTime(new Date(`${ist}+05:30`))
let log: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.resetModules() // a fresh station-index cache per test
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  at('2026-11-29T12:30:00') // 1.5 h after the CPCB fixture's last_update
  Object.assign(upstream, { cpcb: 'ok', om: 'ok', weather: 'ok', geo: 'ok' })
  Object.assign(env, { DATA_GOV_IN_API_KEY: KEY, cpcbConfigured: true })
  vi.stubGlobal('fetch', fetchMock)
  log = vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  // Neither the key nor the data.gov.in URL ever reaches a log line.
  for (const [line] of log.mock.calls) expect(String(line)).not.toMatch(new RegExp(`${KEY}|api-key|data\\.gov\\.in`))
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  after.mockReset()
})

describe('GET /api/air', () => {
  it('CPCB OK: the nearest station within 50 km, its 24-h AQI from sub-indices, an anchored outlook, windows and weather', async () => {
    const { res, body } = await air()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('public, max-age=300')
    expect(body.now).toMatchObject({ aqi: 291, band: 'poor', dominant: 'pm25', pm25: 117 })
    expect(body.now.source).toEqual({
      kind: 'cpcb_station',
      name: expect.stringContaining('Anand Vihar'),
      distanceKm: expect.any(Number),
      observedAt: '2026-11-29T11:00:00+05:30',
      stale: false,
    })
    expect(body.now.source.distanceKm).toBeLessThan(2)
    expect(body.outlook[0]?.time).toBe('2026-11-29T12:00:00+05:30')
    expect(body.outlook.at(-1)?.time).toBe('2026-11-30T23:00:00+05:30') // the fixture ends there (< 48 h ahead)
    expect(body.cleanWindows.length).toBeGreaterThan(0)
    for (const w of body.cleanWindows) expect(w.start >= '12:00' && w.end <= '22:00').toBe(true)
    expect(body.weather).toMatchObject({
      code: expect.any(Number),
      isDay: true,
      observedAt: expect.stringMatching(/\+05:30$/),
    })
    expect(body.updatedAt).toBe('2026-11-29T12:30:00+05:30')
    expect(JSON.parse(String(log.mock.calls.at(-1)?.[0]))).toMatchObject({
      route: '/api/air',
      status: 200,
      source: 'cpcb',
    })
  })

  it('stale (> 3 h): the Open-Meteo estimate; a stale station is still used when Open-Meteo is down', async () => {
    at('2026-11-29T15:30:00')
    const fresh = await air()
    expect(fresh.body.now.source).toMatchObject({
      kind: 'model_estimate',
      name: 'Open-Meteo (CAMS)',
      distanceKm: null,
      observedAt: '2026-11-29T15:00:00+05:30',
      stale: false,
    })
    expect(fresh.body.now.aqi).toEqual(expect.any(Number))
    vi.resetModules()
    upstream.om = 'error'
    const stale = await air()
    expect(stale.body.now.source).toMatchObject({ kind: 'cpcb_station', stale: true })
    expect(stale.body.outlook).toEqual([])
  })

  it.each(['down', 'error', 'empty'] as const)('CPCB %s: 200 with the Open-Meteo estimate', async mode => {
    upstream.cpcb = mode
    const { res, body } = await air()
    expect(res.status).toBe(200)
    expect(body.now.source.kind).toBe('model_estimate')
    expect(body.outlook.length).toBeGreaterThan(24)
  })

  it('CPCB not configured: the Open-Meteo estimate without calling data.gov.in', async () => {
    Object.assign(env, { DATA_GOV_IN_API_KEY: '', cpcbConfigured: false })
    expect((await air()).body.now.source.kind).toBe('model_estimate')
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('data.gov.in'))).toBe(false)
  })

  it('> 50 km from every station: the Open-Meteo estimate', async () => {
    const { body } = await air('lat=15&lon=70') // Arabian Sea
    expect(body.now.source.kind).toBe('model_estimate')
    expect(body.location).toEqual({ lat: 15, lon: 70, label: '15, 70' })
  })

  it('cold index slower than 3 s: that request serves Open-Meteo, the build finishes under after(), the next serves CPCB', async () => {
    upstream.cpcb = 'slow'
    const { GET } = await import('../../app/api/air/route')
    const first = GET(request('/api/air?lat=28.65&lon=77.32'))
    await vi.advanceTimersByTimeAsync(3000)
    expect(AirResponse.parse(await (await first).json()).now.source.kind).toBe('model_estimate')
    expect(after).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4 * 5000) // four pages, never aborted
    await after.mock.calls[0]?.[0]
    const second = AirResponse.parse(await (await GET(request('/api/air?lat=28.65&lon=77.32'))).json())
    expect(second.now.source.kind).toBe('cpcb_station')
  })

  it.each(['empty', 'error'] as const)('a later %s body keeps the last good index', async mode => {
    expect((await air()).body.now.source.kind).toBe('cpcb_station')
    upstream.cpcb = mode
    const { GET } = await import('../../app/api/air/route')
    const calls = () => fetchMock.mock.calls.filter(([url]) => String(url).includes('data.gov.in')).length
    const before = calls()
    for (let i = 0; i < 2; i++) {
      const res = await GET(request('/api/air?lat=28.65&lon=77.32')) // serves the last index, revalidates in the background
      expect(AirResponse.parse(await res.json()).now.source.kind).toBe('cpcb_station')
      await new Promise(resolve => setImmediate(resolve)) // let the background rebuild fail before the next request
    }
    expect(calls()).toBeGreaterThan(before) // the rebuild did run (and threw)
  })

  it('Open-Meteo down, CPCB up: 200 with CPCB now, no outlook or windows', async () => {
    upstream.om = 'down'
    const { res, body } = await air()
    expect(res.status).toBe(200)
    expect(body.now.source.kind).toBe('cpcb_station')
    expect(body).toMatchObject({ outlook: [], cleanWindows: [] })
  })

  it('weather down: 200 with weather null', async () => {
    upstream.weather = 'error'
    const { res, body } = await air()
    expect(res.status).toBe(200)
    expect(body.weather).toBeNull()
  })

  it('both down: 502 AIR_UNAVAILABLE with a reason per upstream, never a URL or key', async () => {
    Object.assign(upstream, { cpcb: 'error', om: 'error' })
    const { res, body } = await air()
    expect(res.status).toBe(502)
    expect(res.headers.get('retry-after')).toBe('60')
    expect(body).toMatchObject({
      code: 'AIR_UNAVAILABLE',
      retryAfter: 60,
      upstreams: { cpcb: 'error', openMeteo: 'http_503' },
      lastGoodAt: null,
    })
    expect(JSON.stringify(body)).not.toMatch(new RegExp(`${KEY}|https?://(?!github)`))
  })

  it.each(['lat=50&lon=77.2', 'lat=28.612&lon=77.2', 'lat=28.6'])('400 for %s', async query => {
    const { res, body } = await air(query)
    expect(res.status).toBe(400)
    expect(body.code).toBe('BAD_REQUEST')
  })
})

describe('buildStationIndex', () => {
  it('parses last_update as IST and stays compact', async () => {
    const { buildStationIndex } = await import('../../lib/server/cpcb')
    const index = await buildStationIndex()
    expect(index.observedAt).toBe('2026-11-29T11:00:00+05:30')
    expect(index.stations.length).toBeGreaterThan(500)
    expect(JSON.stringify(index).length).toBeLessThan(200_000) // far under the 2 MB cache item limit
  })

  it.each(['down', 'error', 'empty'] as const)(
    'throws on a %s response, without the key or URL in the message',
    async mode => {
      upstream.cpcb = mode
      const { buildStationIndex } = await import('../../lib/server/cpcb')
      const err = await buildStationIndex().catch((e: unknown) => e)
      expect(err).toBeInstanceOf(Error)
      expect(String(err)).not.toMatch(new RegExp(`${KEY}|data\\.gov\\.in`))
    },
  )
})

describe('GET /api/places', () => {
  const places = async (q: string) => {
    const { GET } = await import('../../app/api/places/route')
    const res = await GET(request(`/api/places?q=${q}`))
    return { res, body: await res.json() }
  }

  it('works with CPCB down: Open-Meteo geocoding, India only, lat/lon at 0.01°', async () => {
    upstream.cpcb = 'down'
    const { res, body } = await places('delhi')
    expect(res.status).toBe(200)
    expect(body.places[0]).toEqual({
      name: 'Delhi',
      admin1: 'National Capital Territory of Delhi',
      lat: 28.65,
      lon: 77.23,
    })
    expect(body.places.length).toBeLessThanOrEqual(10)
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]))
    expect(url.searchParams.get('countryCode')).toBe('IN')
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('data.gov.in'))).toBe(false)
  })

  it('400 for q shorter than 2 characters; 502 PLACES_UNAVAILABLE when geocoding is down', async () => {
    expect((await places('d')).res.status).toBe(400)
    upstream.geo = 'down'
    const { res, body } = await places('delhi')
    expect(res.status).toBe(502)
    expect(body).toMatchObject({ code: 'PLACES_UNAVAILABLE', upstream: 'network', retryAfter: 60 })
  })
})
