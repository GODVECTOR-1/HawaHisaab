import 'server-only'
import { z } from 'zod'
import type { Place, Weather } from '../core/schemas'
import { outbound } from './e2e-stubs'

// Open-Meteo (no key; TRD §4): air quality 30 min, weather 15 min, geocoding 24 h, through Vercel's regional data cache.
// Lat/lon are rounded to 0.1° in every URL so neighbours share cache entries (and Open-Meteo's per-IP limit).

/** Why an upstream failed: a short reason for logs and the 502 body, never a URL. */
export class UpstreamError extends Error {
  constructor(readonly reason: 'timeout' | 'network' | 'bad_response' | `http_${number}`) {
    super(reason)
  }
}

const round1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1)
/** Open-Meteo local times ('2026-11-29T13:00', asked with timezone=Asia/Kolkata) → ISO 8601 with +05:30. */
export const istIso = (local: string) => `${local}:00+05:30`

async function getJson<S extends z.ZodType>(url: string, revalidate: number, schema: S): Promise<z.output<S>> {
  let res: Response
  try {
    res = await outbound(url, {
      cache: 'force-cache',
      next: { revalidate },
      headers: { 'User-Agent': 'HawaHisaab/1.0' },
      signal: AbortSignal.timeout(5000),
    })
  } catch (err) {
    throw new UpstreamError(err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'network')
  }
  if (!res.ok) throw new UpstreamError(`http_${res.status}`)
  const parsed = schema.safeParse(await res.json().catch(() => null))
  if (!parsed.success) throw new UpstreamError('bad_response')
  return parsed.data
}

const Series = z.array(z.number().nullable())
const AirBody = z.object({
  hourly: z.object({
    time: z.array(z.string()),
    pm2_5: Series,
    pm10: Series,
    nitrogen_dioxide: Series,
    ozone: Series,
    carbon_monoxide: Series,
    sulphur_dioxide: Series,
  }),
})
export type OmHourly = z.output<typeof AirBody>['hourly']

/** CAMS hourly pollutants (µg/m³, CO too) from yesterday 00:00 to tomorrow 23:00 IST: past_days=1, forecast_days=2. */
export async function fetchAirQuality(lat: number, lon: number): Promise<OmHourly> {
  const hourly = 'pm2_5,pm10,nitrogen_dioxide,ozone,carbon_monoxide,sulphur_dioxide'
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${round1(lat)}&longitude=${round1(lon)}&hourly=${hourly}&past_days=1&forecast_days=2&timezone=Asia%2FKolkata`
  return (await getJson(url, 1800, AirBody)).hourly
}

const WeatherBody = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    relative_humidity_2m: z.number(),
    wind_speed_10m: z.number(),
    wind_direction_10m: z.number(),
    precipitation: z.number(),
    weather_code: z.number().int(),
    is_day: z.number(),
  }),
})

/** Current weather for Today's line and sky. A failure gives null and never fails the request. */
export async function fetchWeather(lat: number, lon: number): Promise<Weather | null> {
  const current =
    'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,precipitation,weather_code,is_day'
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${round1(lat)}&longitude=${round1(lon)}&current=${current}&timezone=Asia%2FKolkata`
  try {
    const { current: c } = await getJson(url, 900, WeatherBody)
    return {
      tempC: c.temperature_2m,
      humidityPct: c.relative_humidity_2m,
      windKmh: c.wind_speed_10m,
      windDirDeg: c.wind_direction_10m,
      precipMm: c.precipitation,
      code: c.weather_code,
      isDay: c.is_day === 1,
      observedAt: istIso(c.time),
    }
  } catch {
    return null
  }
}

const GeoBody = z.object({
  results: z
    .array(z.object({ name: z.string(), admin1: z.string().optional(), latitude: z.number(), longitude: z.number() }))
    .optional(),
})
const round2 = (x: number) => Math.round(x * 100) / 100

/** Places in India matching `q` (at most 10), lat/lon at 0.01° so they pass /api/air's 2-decimal rule. */
export async function searchPlaces(q: string): Promise<Place[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=10&countryCode=IN`
  const { results = [] } = await getJson(url, 86400, GeoBody)
  return results
    .slice(0, 10)
    .map(r => ({ name: r.name, admin1: r.admin1 ?? null, lat: round2(r.latitude), lon: round2(r.longitude) }))
}
