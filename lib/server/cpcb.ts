import 'server-only'
import { unstable_cache } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'
import { aqiFromSubIndices } from '../core/aqi'
import type { Pollutant } from '../core/constants'
import { parseCpcbLastUpdate } from '../core/time'
import { env } from '../env'
import { outbound } from './e2e-stubs'

// CPCB real-time AQI via data.gov.in (TRD §4). The feed's values are per-pollutant NAQI sub-indices (C-1).

const SCHEMA_V = '1' // bump when the StationIndex shape changes, so old cache entries are ignored
const PAGE = 1000
const MAX_PAGES = 20
const MIN_RECORDS = 100
const WAIT_MS = 3000
const MAX_KM = 50
export const STALE_MS = 3 * 3_600_000

export interface Station {
  name: string
  city: string
  lat: number
  lon: number
  /** ISO 8601 with +05:30. */
  observedAt: string
  /** Sub-index per pollutant (0–500). */
  sub: Partial<Record<Pollutant, number>>
}
export interface StationIndex {
  /** The newest last_update in the feed. */
  observedAt: string
  stations: Station[]
}

const POLLUTANT: Record<string, Pollutant> = {
  'PM2.5': 'pm25',
  PM10: 'pm10',
  NO2: 'no2',
  OZONE: 'o3',
  CO: 'co',
  SO2: 'so2',
  NH3: 'nh3',
}
const Page = z.object({
  total: z.coerce.number(),
  records: z.array(
    z.object({
      state: z.string(),
      city: z.string(),
      station: z.string(),
      last_update: z.string(),
      latitude: z.string(),
      longitude: z.string(),
      pollutant_id: z.string(),
      avg_value: z.string(),
    }),
  ),
})

/** The only place the data.gov.in URL exists: it carries the key, so it is never logged or put in an error. */
const pageUrl = (key: string, offset: number) =>
  `https://api.data.gov.in/resource/${env.CPCB_RESOURCE_ID}?api-key=${encodeURIComponent(key)}&format=json&limit=${PAGE}&offset=${offset}`

/**
 * Fetches every page (no-store) and builds the compact station index. Throws on an error status, a bad body,
 * fewer than 100 usable records or no parseable IST last_update: a thrown build isn't cached, so the last good index stays.
 */
export async function buildStationIndex(): Promise<StationIndex> {
  const key = env.DATA_GOV_IN_API_KEY
  if (!key) throw new Error('CPCB not configured')
  const records: z.output<typeof Page>['records'] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await outbound(pageUrl(key, page * PAGE), {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null)
    if (!res?.ok) throw new Error(`CPCB page ${page} failed (${res?.status ?? 'network'})`)
    const body = Page.safeParse(await res.json().catch(() => null))
    if (!body.success) throw new Error(`CPCB page ${page} has an unexpected body`)
    records.push(...body.data.records)
    if (body.data.records.length < PAGE || records.length >= body.data.total) break
  }
  const stations = new Map<string, Station>()
  let used = 0
  for (const r of records) {
    const pollutant = POLLUTANT[r.pollutant_id]
    const value = Number(r.avg_value) // "NA" → NaN
    const observedAt = parseCpcbLastUpdate(r.last_update)
    const lat = Number(r.latitude)
    const lon = Number(r.longitude)
    if (!pollutant || !Number.isFinite(value) || !observedAt || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const id = `${r.state}|${r.city}|${r.station}`
    const station = stations.get(id) ?? { name: r.station, city: r.city, lat, lon, observedAt, sub: {} }
    station.sub[pollutant] = value
    if (observedAt > station.observedAt) station.observedAt = observedAt
    stations.set(id, station)
    used++
  }
  if (used < MIN_RECORDS) throw new Error(`CPCB returned ${used} usable records (at least ${MIN_RECORDS} expected)`)
  const list = [...stations.values()]
  return { observedAt: list.reduce((max, s) => (s.observedAt > max ? s.observedAt : max), ''), stations: list }
}

const cachedIndex = unstable_cache(buildStationIndex, ['cpcb-index', SCHEMA_V], { revalidate: 900 })

export type IndexRead = { index: StationIndex } | { reason: 'not_configured' | 'timeout' | 'error' }

/**
 * The cached index without waiting more than 3 s. A slower (cold) build is never aborted: after() keeps it running
 * past the response so it fills the cache for the next request.
 */
export async function readIndex(): Promise<IndexRead> {
  if (!env.cpcbConfigured) return { reason: 'not_configured' }
  // ponytail: unstable_cache doesn't dedupe, so concurrent cold requests each start a build; add an in-flight memo if data.gov.in rate-limits.
  const build = cachedIndex()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>(resolve => (timer = setTimeout(resolve, WAIT_MS, 'timeout')))
  try {
    const won = await Promise.race([build, timeout])
    if (won !== 'timeout') return { index: won }
    after(build.catch(() => undefined))
    return { reason: 'timeout' }
  } catch {
    return { reason: 'error' }
  } finally {
    clearTimeout(timer)
  }
}

/** Great-circle distance in km (haversine, R = 6371 km). */
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(a))
}

/**
 * The nearest station within 50 km that can give an AQI (≥ 3 pollutants incl. PM2.5 or PM10, SCIENCE §1), or null.
 * A closer station missing PM data is skipped rather than handing the whole place to the Open-Meteo estimate.
 */
export function nearest(index: StationIndex, lat: number, lon: number): { station: Station; km: number } | null {
  let best: { station: Station; km: number } | null = null
  for (const station of index.stations) {
    const km = haversineKm(lat, lon, station.lat, station.lon)
    if (km <= MAX_KM && (!best || km < best.km) && aqiFromSubIndices(station.sub, null).aqi !== null)
      best = { station, km }
  }
  return best
}
