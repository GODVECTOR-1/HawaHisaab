import 'server-only'
import { aqiFromSubIndices, bandFromPm25, computeAqi, concentrationFromSubIndex, type AqiResult } from '../core/aqi'
import { okLimit } from '../core/dose'
import { adjustOutlook, cleanWindows, scaleFactor, trailingMean } from '../core/forecast'
import type { AirResponse } from '../core/schemas'
import { clockIst, hourIst, todayIst } from '../core/time'
import { nearest, readIndex, STALE_MS } from './cpcb'
import { fetchAirQuality, fetchWeather, istIso, UpstreamError, type OmHourly } from './openmeteo'
import { RouteError } from './route'

// API.md GET /api/air, shared by /api/air, plan, room-coach and ask: the same non-waiting read of CPCB (≤ 3 s).

const OUTLOOK_HOURS = 48
const WINDOW_FROM = 6
const WINDOW_TO = 22
/** /api/air has no member, so its windows use a healthy adult's limit; the plan computes per-member windows. */
const DEFAULT_OK_LIMIT = okLimit({ ageGroup: '18_59', conditions: [] })

type Now = Omit<AirResponse['now'], 'source'>
const toNow = (r: AqiResult, pm25: number | null): Now | null =>
  r.band ? { aqi: r.aqi, band: r.band, dominant: r.dominant, pm25: pm25 === null ? null : Math.round(pm25) } : null

/** The model's 24-h AQI from trailing means like CPCB's: 24 h (8 h for CO and O₃); CO µg/m³ → mg/m³. */
function modelNow(om: OmHourly, now: Date) {
  const nowIndex = om.time.indexOf(`${todayIst(now)}T${String(hourIst(now)).padStart(2, '0')}:00`)
  if (nowIndex < 0) return null
  const series = (values: (number | null)[]) => values.map(v => v ?? NaN)
  const mean = (values: (number | null)[], hours: number) => trailingMean(series(values), nowIndex, hours)
  const co = mean(om.carbon_monoxide, 8)
  const pm25Mean = mean(om.pm2_5, 24)
  const pollutants = {
    pm25: pm25Mean,
    pm10: mean(om.pm10, 24),
    no2: mean(om.nitrogen_dioxide, 24),
    so2: mean(om.sulphur_dioxide, 24),
    o3: mean(om.ozone, 8),
    co: co && co / 1000,
  }
  const result = toNow(computeAqi(pollutants), pm25Mean)
  return result && { result, nowIndex, pm25Mean, pm25: series(om.pm2_5), times: om.time }
}

type Model = NonNullable<ReturnType<typeof modelNow>>
type Hit = NonNullable<ReturnType<typeof nearest>>

/** Which reading serves "now": a fresh station, else the model, else a stale station; with neither, `unavailable()`. */
function currentReading(
  hit: Hit | null,
  station: Now | null,
  model: Model | null,
  stale: boolean,
  unavailable: () => RouteError,
): AirResponse['now'] {
  if (hit && station && (!stale || !model)) {
    const distanceKm = Math.round(hit.km * 10) / 10
    const name = `CPCB · ${hit.station.name}`
    return { ...station, source: { kind: 'cpcb_station', name, distanceKm, observedAt: hit.station.observedAt, stale } }
  }
  if (model) {
    const observedAt = istIso(model.times[model.nowIndex] ?? '')
    return {
      ...model.result,
      source: { kind: 'model_estimate', name: 'Open-Meteo (CAMS)', distanceKm: null, observedAt, stale: false },
    }
  }
  throw unavailable()
}

/**
 * The model's next 48 h scaled by `scale`, today's clean windows (from 22:00, tomorrow's), and today's 24 hourly
 * values with gaps filled by the day's mean (null when the model does not cover all of today).
 */
function forecastFrom(model: Model, now: Date, scale: number) {
  const adjusted = adjustOutlook(model.pm25, scale, model.nowIndex)
  const outlook: AirResponse['outlook'] = []
  for (let i = model.nowIndex; i < Math.min(adjusted.length, model.nowIndex + OUTLOOK_HOURS); i++) {
    const pm25 = adjusted[i] ?? NaN
    if (Number.isFinite(pm25))
      outlook.push({ time: istIso(model.times[i] ?? ''), pm25: Math.round(pm25), band: bandFromPm25(pm25) })
  }
  const hour = hourIst(now)
  const tomorrow = hour >= WINDOW_TO
  const today = adjusted.slice(model.nowIndex - hour, model.nowIndex - hour + 24)
  const known = today.filter(Number.isFinite)
  const mean = known.reduce((a, b) => a + b, 0) / known.length
  const day = today.length === 24 && known.length ? today.map(v => (Number.isFinite(v) ? v : mean)) : null
  const dayStart = model.nowIndex - hour + (tomorrow ? 24 : 0)
  const windows = cleanWindows(
    adjusted.slice(dayStart, dayStart + 24),
    DEFAULT_OK_LIMIT,
    tomorrow ? WINDOW_FROM : Math.max(WINDOW_FROM, hour),
    WINDOW_TO,
  )
  return { outlook, cleanWindows: windows, day }
}

/** The air for one place: the API response, which source served it, and today's hourly series for lib/core. */
export interface Air {
  air: AirResponse
  source: 'cpcb' | 'open-meteo'
  /** Today's adjusted hourly PM2.5 (IST hours 0–23, gaps filled with the day's mean) for the day model; flat at the station's 24-h value without a forecast. */
  day: number[] | null
}

/**
 * CPCB when the nearest station is within 50 km and fresh (≤ 3 h), else the Open-Meteo estimate; a stale station is
 * still used when Open-Meteo is down. 502 AIR_UNAVAILABLE only when neither gives a band.
 */
export async function getAir(lat: number, lon: number, now: Date): Promise<Air> {
  const [cpcb, om, weather] = await Promise.all([
    readIndex(),
    fetchAirQuality(lat, lon).catch((err: unknown) =>
      err instanceof UpstreamError ? err : new UpstreamError('network'),
    ),
    fetchWeather(lat, lon),
  ])
  const index = 'index' in cpcb ? cpcb.index : null
  const hit = index && nearest(index, lat, lon)
  // The feed publishes sub-indices (C-1); PM2.5 in µg/m³ comes from inverting its sub-index.
  const stationPm25 = hit && concentrationFromSubIndex('pm25', hit.station.sub.pm25)
  const station = hit && toNow(aqiFromSubIndices(hit.station.sub, stationPm25), stationPm25)
  const model = om instanceof UpstreamError ? null : modelNow(om, now)
  const stale = hit ? now.getTime() - Date.parse(hit.station.observedAt) > STALE_MS : false

  const current = currentReading(
    hit,
    station,
    model,
    stale,
    () =>
      new RouteError('AIR_UNAVAILABLE', 'Neither CPCB nor Open-Meteo has air data for this place right now.', {
        retryAfter: 60,
        upstreams: {
          cpcb: 'reason' in cpcb ? cpcb.reason : hit ? 'no_pm_data' : 'no_station_within_50km',
          openMeteo: om instanceof UpstreamError ? om.reason : 'no_data',
        },
        lastGoodAt: index?.observedAt ?? null,
      }),
  )
  const usedCpcb = current.source.kind === 'cpcb_station'

  const air: AirResponse = {
    location: { lat, lon, label: hit ? hit.station.city : `${lat}, ${lon}` },
    now: current,
    outlook: [],
    cleanWindows: [],
    weather,
    today: null,
    updatedAt: `${todayIst(now)}T${clockIst(now)}:00+05:30`,
  }
  let day: number[] | null = current.pm25 === null ? null : new Array<number>(24).fill(current.pm25)
  if (model) {
    // SCIENCE §3: anchor CAMS to the station's 24-h PM2.5 (like for like), fading over ~12 h.
    const forecast = forecastFrom(model, now, usedCpcb ? scaleFactor(stationPm25 ?? null, model.pm25Mean) : 1)
    air.outlook = forecast.outlook
    air.cleanWindows = forecast.cleanWindows
    day = forecast.day ?? day
  }
  // One rounded series for the response and the plan, so the browser What-If reproduces the plan's impacts.
  day = day && day.map(v => Math.round(v * 10) / 10)
  air.today = day
  return { air, source: usedCpcb ? 'cpcb' : 'open-meteo', day }
}
