import { existsSync, readFileSync } from 'node:fs'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RoomCoachResponse, type AirResponse } from '../../lib/core/schemas'
import type { RoomCoachInput } from '../../lib/server/room-ai'
import { LANG_ERROR } from '../../lib/server/plan-ai'
import { validateRooms } from '../../lib/server/room-ai'

// POST /api/room-coach with a fake Gemini, a fake Supabase (RLS = only the session's households exist) and warm air.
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
const cache = vi.hoisted(() => new Map<string, unknown>())
vi.mock('next/cache', () => ({
  unstable_cache:
    <T>(fn: () => Promise<T>, keyParts: string[]) =>
    async () => {
      const key = JSON.stringify(keyParts)
      if (!cache.has(key)) cache.set(key, await fn())
      return cache.get(key) as T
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
  outlook: [],
  cleanWindows: [],
  weather: null,
  today: DAY,
  updatedAt: '2026-11-29T12:30:00+05:30',
}
vi.mock('../../lib/server/air', () => ({ getAir: vi.fn(async () => ({ air: AIR, source: 'cpcb', day: DAY })) }))

const HID = 'a0000000-0000-4000-8000-000000000000'
const room = (id: string, sort: number, name: string, kind: string, purifier: number | null, habit: string) => ({
  id,
  sort,
  name,
  kind,
  area_m2: 12,
  height_m: 3,
  purifier_cadr: purifier,
  window_habit: habit,
})
const household = (rooms: unknown[]) => ({
  id: HID,
  lat: 28.65,
  lon: 77.32,
  cooking_fuel: 'lpg_png',
  indoor_sources: ['incense', 'mosquito_coil'],
  members: [
    {
      id: 'm1',
      sort: 0,
      nickname: 'Dadi',
      avatar: '👵',
      age_group: '60_plus',
      conditions: ['asthma_copd'],
      commute_mode: 'none',
      commute_start: null,
      commute_minutes: null,
      commute_km: null,
      activity: 'walk',
      activity_start: '06:30:00',
      activity_minutes: 40,
      daytime_indoors: 'home',
    },
  ],
  rooms,
})
const ROOMS = [
  room('b0000000-0000-4000-8000-000000000001', 0, 'Bedroom', 'bedroom', 250, 'mostly_closed'),
  room('b0000000-0000-4000-8000-000000000002', 1, "Dadi's room", 'bedroom', null, 'open_morning'),
  room('b0000000-0000-4000-8000-000000000003', 2, 'Living', 'living', null, 'open_often'),
]
const db = vi.hoisted(() => ({ household: null as unknown }))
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
        maybeSingle: async () => ({ data: id === HID ? db.household : null, error: null }),
      }
      return q
    },
  }),
}))

/** A valid Gemini answer for whatever input it gets: names each room and picks its first allowed tip. */
function answer(input: RoomCoachInput) {
  return {
    rooms: input.rooms.map(r => {
      const tip = r.candidateActions[0] ?? input.householdActions[0]
      return {
        key: r.key,
        explanation: `${r.name}: keep the windows shut for now.`,
        tips: tip ? [{ actionId: tip.id, text: 'Try this today' }] : [],
      }
    }),
  }
}
const inputOf = (req: { contents: string }) => JSON.parse(req.contents.split('\n\n')[0] ?? '') as RoomCoachInput
const reply = (body: unknown) => ({ text: JSON.stringify(body), candidates: [{ finishReason: 'STOP' }] })

async function coach(body: Record<string, unknown>) {
  const { POST } = await import('../../app/api/room-coach/route')
  const res = await POST(
    new NextRequest('http://localhost/api/room-coach', {
      method: 'POST',
      body: JSON.stringify({ householdId: HID, lang: 'en', ...body }),
    }),
  )
  return { res, body: res.ok ? RoomCoachResponse.parse(await res.json()) : await res.json() }
}

beforeEach(() => {
  vi.resetModules()
  cache.clear()
  Object.assign(env, { GEMINI_API_KEY: 'test-key', GEMINI_DAILY_CAP: 1000 })
  db.household = household(ROOMS)
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-11-29T12:30:00+05:30'))
  vi.spyOn(console, 'log').mockImplementation(() => {})
  generateContent.mockImplementation(async (req: { contents: string }) => reply(answer(inputOf(req))))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  generateContent.mockReset()
})

describe('POST /api/room-coach', () => {
  it('Gemini: every room with lib/core numbers, its real name and id, tips with impacts; Gemini saw keys, not ids', async () => {
    const { res, body } = await coach({})
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ generatedBy: 'gemini', fallbackReason: null, aiAvailable: true })
    expect(body.rooms.map((r: { roomId: string; name: string }) => [r.roomId.slice(-1), r.name])).toEqual([
      ['1', 'Bedroom'],
      ['2', "Dadi's room"],
      ['3', 'Living'],
    ])
    for (const r of body.rooms) {
      expect(r.explanation).toContain(r.name)
      expect(r.indoorPm25Now).toBeGreaterThan(0)
      expect(r.ventilateReason).toMatch(/Outside air is (cleaner|dirtier)/)
    }
    // The purifier room can reach a safe level; the open-window rooms against Delhi air cannot.
    expect(body.rooms[0].minutesToSafe).toBeGreaterThan(0)
    expect(body.rooms[2].minutesToSafe).toBeNull()
    expect(body.rooms[0].tips[0]).toMatchObject({
      actionId: 'purifier_bedroom_night',
      impact: { exposureQuantified: true },
    })
    expect(body.rooms[0].tips[0].impact.deltaCig).toBeLessThan(0)
    const sent = String(generateContent.mock.calls[0]?.[0]?.contents)
    expect(sent).not.toContain('b0000000')
    expect(inputOf({ contents: sent }).rooms.map(r => r.key)).toEqual(['r1', 'r2', 'r3'])
  })

  it('a second identical request is served from the shared cache (no Gemini call)', async () => {
    await coach({})
    await coach({})
    expect(generateContent).toHaveBeenCalledTimes(1)
  })

  it('an explanation that does not name its room → retry → rules, en and hi templates naming the rooms', async () => {
    generateContent.mockImplementation(async (req: { contents: string }) => {
      const out = answer(inputOf(req))
      out.rooms[1] = { ...(out.rooms[1] ?? { key: 'r2', tips: [] }), explanation: 'Keep the windows shut for now.' }
      return reply(out)
    })
    const en = (await coach({})).body
    expect(en).toMatchObject({ generatedBy: 'rules', fallbackReason: 'invalid_output' })
    expect(generateContent).toHaveBeenCalledTimes(2)
    expect(en.rooms[0].explanation).toMatch(
      /^With the windows shut and the purifier on, Bedroom reaches a safe level in about \d+ minutes\./,
    )
    expect(en.rooms[2].explanation).toContain("Living won't reach a safe level today")
    expect(en.rooms[0].tips[0].text).toBe('Run the purifier in Bedroom 21:00-07:00')
    env.GEMINI_API_KEY = undefined
    vi.resetModules()
    const hi = (await coach({ lang: 'hi' })).body
    expect(hi).toMatchObject({ generatedBy: 'rules', fallbackReason: 'unavailable' })
    expect(hi.rooms[1].explanation).toContain("Dadi's room")
    expect(hi.rooms[1].ventilateReason).toMatch(/बाहर की हवा/)
    // Household tips appear once across the rooms, not on every card.
    const ids = hi.rooms.flatMap((r: { tips: { actionId: string }[] }) => r.tips.map(t => t.actionId))
    expect(ids.filter((id: string) => id === 'no_incense')).toHaveLength(1)
  })

  it('a tip outside the room allowlist or a number in the text fails validation', () => {
    const input = {
      lang: 'en',
      air: { band: 'poor' },
      sources: { cookingFuel: 'lpg_png', indoorSources: [] },
      rooms: [
        {
          key: 'r1',
          name: 'Room 2',
          kind: 'bedroom',
          indoorPm25Now: 80,
          band: 'moderate',
          minutesToSafe: 20,
          ventilateNow: false,
          bestVentilationHour: '16:00',
          hasPurifier: true,
          windowHabit: 'mostly_closed',
          candidateActions: [{ id: 'purifier_bedroom_night', label: '' }],
        },
      ],
      householdActions: [{ id: 'wet_mop', label: '' }],
    } satisfies RoomCoachInput
    const ok = {
      rooms: [
        {
          key: 'r1',
          explanation: 'Room 2 clears with the purifier; air it at 16:00.',
          tips: [{ actionId: 'wet_mop', text: 'Wet-mop' }],
        },
      ],
    }
    expect(validateRooms(ok, input).ok).toBe(true) // the digit in the room's own name is fine
    expect(validateRooms({ rooms: [{ ...ok.rooms[0], explanation: 'Room 2 is safe in 20 minutes.' }] }, input).ok).toBe(
      false,
    )
    expect(
      validateRooms({ rooms: [{ ...ok.rooms[0], tips: [{ actionId: 'commute_metro', text: 'x' }] }] }, input).ok,
    ).toBe(false)
    expect(validateRooms({ rooms: [] }, input)).toMatchObject({ ok: false, errors: ['rooms: r1 is missing'] })
    // A Hindi request answered in English fails (the room's own name does not count as Hindi).
    const hi = { ...input, lang: 'hi', rooms: input.rooms.map(r => ({ ...r, name: 'कमरा' })) } satisfies RoomCoachInput
    const english = { rooms: [{ ...ok.rooms[0], explanation: 'कमरा clears with the purifier.' }] }
    expect(validateRooms(english, hi)).toMatchObject({ ok: false, errors: [LANG_ERROR] })
    expect(validateRooms({ rooms: [{ ...ok.rooms[0], explanation: 'कमरा प्यूरीफ़ायर से साफ़ होगा।' }] }, hi).ok).toBe(true)
  })

  it('roomId narrows to that room; an unknown room or another household is 404', async () => {
    const one = (await coach({ roomId: ROOMS[1]?.id })).body
    expect(one.rooms.map((r: { name: string }) => r.name)).toEqual(["Dadi's room"])
    expect((await coach({ roomId: 'c0000000-0000-4000-8000-000000000009' })).res.status).toBe(404)
    expect((await coach({ householdId: 'c0000000-0000-4000-8000-000000000000' })).body.code).toBe('NOT_FOUND')
  })

  it('a household with no rooms returns rooms: [] without calling Gemini', async () => {
    db.household = household([])
    expect((await coach({})).body).toEqual({ generatedBy: 'rules', fallbackReason: null, aiAvailable: true, rooms: [] })
    expect(generateContent).not.toHaveBeenCalled()
  })
})

// Raw answers from the first `npm run eval:ai` that reached the model; every answer but the last in a case was
// rejected (that triggered the retry), the last gets the recorded verdict.
describe('recorded Room Coach outputs (validator fixtures)', () => {
  const file = 'test/fixtures/gemini-rooms.json'
  const records: { case: string; lang: string; input: RoomCoachInput; raw: unknown[]; valid: boolean }[] = existsSync(
    file,
  )
    ? JSON.parse(readFileSync(file, 'utf8'))
    : []
  it.skipIf(!records.length)('the validator gives every recorded answer its recorded verdict', () => {
    for (const r of records)
      r.raw.forEach((answer, i) =>
        expect(validateRooms(answer, r.input).ok, `${r.lang} · answer ${i + 1}`).toBe(
          i === r.raw.length - 1 ? r.valid : false,
        ),
      )
  })
})
