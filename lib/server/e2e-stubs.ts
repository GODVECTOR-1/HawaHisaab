import 'server-only'
import { readFile } from 'node:fs/promises'
import type { GenerateContentResponse } from '@google/genai'
import { todayIst } from '../core/time'
import { env } from '../env'

// E2E_STUBS=1 (never in production: lib/env ignores it when VERCEL_ENV is "production"): outbound calls answer from
// the recorded fixtures in test/fixtures, moved to today's IST date so the E2E walk never goes stale. Supabase stays
// real (the walk signs in anonymously and deletes its household at the end).

const fixture = async (name: string): Promise<unknown> =>
  JSON.parse(await readFile(`${process.cwd()}/test/fixtures/${name}`, 'utf8'))
const istDay = (offsetDays: number) => todayIst(new Date(Date.now() + offsetDays * 86_400_000))
const hh = (h: number) => String(h).padStart(2, '0')
const hourNow = () =>
  Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(
      new Date(),
    ),
  )

async function stubbed(url: URL): Promise<unknown> {
  if (url.hostname === 'api.data.gov.in') {
    const pages = (await fixture('cpcb-sample.json')) as { records: { last_update: string }[] }[]
    const [y, m, d] = istDay(0).split('-')
    const stamp = `${d}-${m}-${y} ${hh(hourNow())}:00:00` // fresh: observed this hour
    const page = pages[Number(url.searchParams.get('offset')) / 1000] ?? { total: 0, records: [] }
    return { ...page, records: page.records.map(r => ({ ...r, last_update: stamp })) }
  }
  if (url.hostname === 'air-quality-api.open-meteo.com') {
    const body = (await fixture('openmeteo-air.json')) as { hourly: Record<string, unknown[]> }
    const time = [-1, 0, 1].flatMap(day => Array.from({ length: 24 }, (_, h) => `${istDay(day)}T${hh(h)}:00`))
    return { ...body, hourly: { ...body.hourly, time } }
  }
  if (url.hostname === 'api.open-meteo.com') {
    const body = (await fixture('openmeteo-weather.json')) as { current: Record<string, unknown> }
    return { ...body, current: { ...body.current, time: `${istDay(0)}T${hh(hourNow())}:00` } }
  }
  if (url.hostname === 'geocoding-api.open-meteo.com') return fixture('openmeteo-geocode.json')
  return null
}

/** fetch for the air and place upstreams: the fixture under E2E_STUBS, else the network. */
export async function outbound(url: string, init?: RequestInit): Promise<Response> {
  if (env.e2eStubs) {
    const body = await stubbed(new URL(url))
    if (body !== null) return Response.json(body)
  }
  return fetch(url, init)
}

type Part = { functionResponse?: unknown }
/**
 * Gemini under E2E_STUBS: Ask makes one real tool round trip (get_air_now, then an answer naming the source);
 * structured tasks (plan, room coach) get no answer, so they show the rules fallback the way an expired key would.
 */
export function stubModel(request: { contents: unknown; config: { tools?: unknown } }): GenerateContentResponse | null {
  if (!request.config.tools) return null
  const contents = Array.isArray(request.contents) ? (request.contents as { parts?: Part[] }[]) : []
  const answered = contents.some(c => c.parts?.some(p => p.functionResponse))
  const reply = (parts: unknown[], extra: object) =>
    ({
      candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }],
      ...extra,
    }) as unknown as GenerateContentResponse
  if (answered) {
    const text = 'E2E stub: the air near you is poor right now, so play indoors and check again in the afternoon.'
    return reply([{ text }], { text, functionCalls: undefined })
  }
  const call = { name: 'get_air_now', args: {} }
  return reply([{ functionCall: call }], { text: undefined, functionCalls: [call] })
}
