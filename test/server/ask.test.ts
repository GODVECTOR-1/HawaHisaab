import { ApiError } from '@google/genai'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AskResponse, type AirResponse } from '../../lib/core/schemas'

// POST /api/ask with a fake Gemini that issues function calls, a fake Supabase and warm air.
const env = vi.hoisted(() => ({
  GEMINI_API_KEY: 'test-key' as string | undefined,
  GEMINI_MODEL: 'gemini-3.8-flash',
  GEMINI_DAILY_CAP: 1000,
}))
vi.mock('../../lib/env', () => ({ env }))
const generateContent = vi.hoisted(() => vi.fn())
vi.mock('@google/genai', async importOriginal => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: class {
    models = { generateContent }
  },
}))

const DAY = [
  215, 222, 228, 224, 210, 196, 188, 199, 207, 192, 170, 148, 126, 108, 96, 99, 112, 134, 162, 189, 206, 218, 226, 220,
]
const source = {
  kind: 'cpcb_station' as const,
  name: 'CPCB · Anand Vihar',
  distanceKm: 0.5,
  observedAt: '2026-11-29T11:00:00+05:30',
  stale: false,
}
const AIR: AirResponse = {
  location: { lat: 28.65, lon: 77.32, label: 'Delhi' },
  now: { aqi: 312, band: 'very_poor', dominant: 'pm25', pm25: 137, source },
  outlook: DAY.slice(12).map((pm25, i) => ({
    time: `2026-11-29T${String(12 + i).padStart(2, '0')}:00:00+05:30`,
    pm25,
    band: 'poor' as const,
  })),
  cleanWindows: [{ start: '14:00', end: '16:00', meanPm25: 97, leastBad: true }],
  weather: null,
  today: DAY,
  updatedAt: '2026-11-29T12:30:00+05:30',
}
const getAir = vi.hoisted(() => vi.fn())
vi.mock('../../lib/server/air', () => ({ getAir }))

const HID = 'a0000000-0000-4000-8000-000000000000'
const OTHER_MEMBER = 'b0000000-0000-4000-8000-0000000000aa' // another sign-in's member id
const household = {
  id: HID,
  lat: 28.65,
  lon: 77.32,
  cooking_fuel: 'lpg_png',
  indoor_sources: [],
  members: [
    {
      id: 'a-riya',
      sort: 0,
      nickname: 'Riya',
      avatar: '👩',
      age_group: '18_59',
      conditions: [],
      commute_mode: 'auto',
      commute_start: '08:30:00',
      commute_minutes: 45,
      commute_km: 8,
      activity: 'none',
      activity_start: null,
      activity_minutes: null,
      daytime_indoors: 'office',
    },
    {
      id: 'a-aarav',
      sort: 1,
      nickname: 'Aarav',
      avatar: '🧒',
      age_group: '5_12',
      conditions: [],
      commute_mode: 'none',
      commute_start: null,
      commute_minutes: null,
      commute_km: null,
      activity: 'play',
      activity_start: '17:00:00',
      activity_minutes: 60,
      daytime_indoors: 'school',
    },
  ],
  rooms: [
    {
      id: 'a-r1',
      sort: 0,
      name: 'Bedroom',
      kind: 'bedroom',
      area_m2: 12,
      height_m: 3,
      purifier_cadr: 250,
      window_habit: 'mostly_closed',
    },
  ],
}
vi.mock('../../lib/server/supabase', () => ({
  createSupabase: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from: () => {
      let id = ''
      const q = {
        select: () => q,
        eq: (_: string, value: string) => {
          id = value
          return q
        },
        maybeSingle: async () => ({ data: id === HID ? household : null, error: null }),
      }
      return q
    },
  }),
}))

type Call = { name: string; args?: Record<string, unknown>; id?: string }
const tool = (...calls: Call[]) => ({
  functionCalls: calls,
  candidates: [
    { finishReason: 'STOP', content: { role: 'model', parts: calls.map(functionCall => ({ functionCall })) } },
  ],
})
const say = (text: string) => ({
  text,
  functionCalls: undefined,
  candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text }] } }],
})
type Sent = {
  contents: {
    role: string
    parts: { text?: string; functionResponse?: { name: string; response: Record<string, unknown> } }[]
  }[]
  config: Record<string, unknown>
}
const sent = (n: number) => generateContent.mock.calls[n]?.[0] as Sent
const lastResponses = (n: number) =>
  sent(n)
    .contents.at(-1)
    ?.parts.map(p => p.functionResponse) ?? []

let ip = 0
async function ask(body: Record<string, unknown> = {}) {
  const { POST } = await import('../../app/api/ask/route')
  const res = await POST(
    new NextRequest('http://localhost/api/ask', {
      method: 'POST',
      headers: { 'x-real-ip': `198.51.100.${++ip}` },
      body: JSON.stringify({ householdId: HID, message: 'Is the air OK now?', history: [], lang: 'en', ...body }),
    }),
  )
  return { res, body: res.ok ? AskResponse.parse(await res.json()) : await res.json() }
}

beforeEach(() => {
  vi.resetModules()
  Object.assign(env, { GEMINI_API_KEY: 'test-key', GEMINI_DAILY_CAP: 1000 })
  getAir.mockResolvedValue({ air: AIR, source: 'cpcb', day: DAY })
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-11-29T12:30:00+05:30'))
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  generateContent.mockReset()
})

describe('POST /api/ask', () => {
  it('tool round trip: get_air_now → answer citing the source; the question goes in <user_message>', async () => {
    generateContent
      .mockResolvedValueOnce(tool({ name: 'get_air_now', args: {}, id: 'c1' }))
      .mockResolvedValueOnce(say('AQI 312 (very poor) at CPCB · Anand Vihar, 11:00 am. Stay in.'))
    const { res, body } = await ask()
    expect(res.status).toBe(200)
    expect(body).toEqual({
      answer: 'AQI 312 (very poor) at CPCB · Anand Vihar, 11:00 am. Stay in.',
      fallbackReason: null,
      refusal: null,
      toolsUsed: ['get_air_now'],
      sources: [source],
    })
    expect(sent(0).contents[0]?.parts[0]?.text).toBe('<user_message>Is the air OK now?</user_message>')
    expect(lastResponses(1)[0]).toMatchObject({
      name: 'get_air_now',
      response: {
        now: { aqi: 312, source: { name: 'CPCB · Anand Vihar', observedAt: source.observedAt } },
        observedTime: '11:00 am',
      },
    })
  })

  it("simulate_choice rejects a member key that isn't in the session household, and computes one that is", async () => {
    generateContent
      .mockResolvedValueOnce(
        tool(
          { name: 'simulate_choice', args: { member: OTHER_MEMBER, actionId: 'commute_metro' } },
          { name: 'simulate_choice', args: { member: 'm9', actionId: 'commute_metro' } },
        ),
      )
      .mockResolvedValueOnce(tool({ name: 'simulate_choice', args: { member: 'm1', actionId: 'commute_metro' } }))
      .mockResolvedValueOnce(say('Riya saves some exposure on the metro.'))
    const { body } = await ask({ message: 'What if Riya takes the metro?' })
    const [other, unknown] = lastResponses(1)
    expect(other?.response.error).toMatch(/no member/)
    expect(unknown?.response.error).toMatch(/no member "m9"/)
    const metro = lastResponses(2)[0]?.response as { applicable: boolean; impact: { deltaCig: number } }
    expect(metro.applicable).toBe(true)
    expect(metro.impact.deltaCig).toBeLessThan(0)
    expect(body.toolsUsed).toEqual(['simulate_choice'])
  })

  it('at most 4 tool calls: the fifth round is sent with function calling off', async () => {
    generateContent
      .mockResolvedValueOnce(tool({ name: 'get_household' }))
      .mockResolvedValueOnce(tool({ name: 'get_outlook', args: { hours: 6 } }))
    generateContent.mockImplementation(async (req: Sent) =>
      req.config.toolConfig ? say('Here is what I found.') : tool({ name: 'get_household' }),
    )
    const { body } = await ask()
    expect(generateContent).toHaveBeenCalledTimes(5)
    expect(sent(4).config.toolConfig).toEqual({ functionCallingConfig: { mode: 'NONE' } })
    expect(body).toMatchObject({ answer: 'Here is what I found.', toolsUsed: ['get_household', 'get_outlook'] })
    expect((lastResponses(2)[0]?.response.outlook as unknown[]).length).toBe(6)
  })

  it('a round that hangs → answer null, timeout at 7 s', async () => {
    generateContent.mockReturnValue(new Promise(() => {}))
    await import('../../app/api/ask/route')
    const pending = ask()
    await vi.advanceTimersByTimeAsync(7000)
    expect((await pending).body).toMatchObject({ answer: null, fallbackReason: 'timeout' })
  })

  it('the whole loop stops at 15 s', async () => {
    generateContent.mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve(tool({ name: 'get_air_now' })), 6000)),
    )
    await import('../../app/api/ask/route')
    const started = Date.now()
    const pending = ask()
    await vi.advanceTimersByTimeAsync(15000)
    expect((await pending).body).toMatchObject({ answer: null, fallbackReason: 'timeout' })
    expect(Date.now() - started).toBeLessThanOrEqual(15000)
  })

  it('a Gemini failure mid-loop → 200, answer null with its fallbackReason', async () => {
    generateContent
      .mockResolvedValueOnce(tool({ name: 'get_air_now' }))
      .mockRejectedValueOnce(new ApiError({ status: 429, message: 'busy' }))
    const { res, body } = await ask()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ answer: null, fallbackReason: 'upstream_busy', toolsUsed: ['get_air_now'] })
  })

  it.each([
    ['OFF_TOPIC', 'en', 'off_topic', /air quality/],
    ['DIAGNOSIS.', 'hi', 'diagnosis', /डॉक्टर/],
  ] as const)('%s → refusal %s with the fixed reply', async (reply, lang, refusal, text) => {
    generateContent.mockResolvedValue(say(reply))
    const { body } = await ask({ lang, message: 'Do I have asthma?' })
    expect(body).toMatchObject({ refusal, fallbackReason: null, toolsUsed: [], sources: [] })
    expect(body.answer).toMatch(text)
  })

  it('no key → answer null, unavailable, without calling Gemini', async () => {
    env.GEMINI_API_KEY = undefined
    expect((await ask()).body).toMatchObject({ answer: null, fallbackReason: 'unavailable' })
    expect(generateContent).not.toHaveBeenCalled()
  })

  it('400 over 1000 characters or 10 history turns; 404 for another household', async () => {
    expect((await ask({ message: 'x'.repeat(1001) })).res.status).toBe(400)
    expect((await ask({ history: Array.from({ length: 11 }, () => ({ role: 'user', text: 'hi' })) })).res.status).toBe(
      400,
    )
    expect((await ask({ householdId: 'c0000000-0000-4000-8000-000000000000' })).res.status).toBe(404)
  })
})
