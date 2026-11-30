import { ApiError } from '@google/genai'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanResponse, type AirResponse } from '../../lib/core/schemas'
import type { PlanInput } from '../../lib/server/plan-ai'
import { HouseholdRow } from '../../lib/household-row'
import { buildPlanContext } from '../../lib/server/plan-input'

/** The value, or a thrown error when a test fixture is missing it (no non-null assertions). */
const at = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('missing fixture value')
  return value
}

// POST /api/plan with a fake Gemini, a fake Supabase (RLS = only the session's households exist) and warm air.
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
// unstable_cache keyed on its key parts; a rejected run is not kept (as on Vercel). Like Next, it forbids reading
// request headers inside the cached function (the test request below throws if that happens).
const cache = vi.hoisted(() => ({ map: new Map<string, unknown>(), inside: false }))
vi.mock('next/cache', () => ({
  unstable_cache:
    <T>(fn: () => Promise<T>, keyParts: string[]) =>
    async () => {
      const key = JSON.stringify(keyParts)
      if (!cache.map.has(key)) {
        cache.inside = true
        try {
          cache.map.set(key, await fn())
        } finally {
          cache.inside = false
        }
      }
      return cache.map.get(key) as T
    },
}))

// Delhi winter day (hourly PM2.5, IST 0–23) and the air the route reads without waiting.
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
  cleanWindows: [{ start: '14:00', end: '16:00', meanPm25: 97, leastBad: true }],
  weather: null,
  today: DAY,
  updatedAt: '2026-11-29T12:30:00+05:30',
}
vi.mock('../../lib/server/air', () => ({ getAir: vi.fn(async () => ({ air: AIR, source: 'cpcb', day: DAY })) }))

// The example family (DATABASE.md) as the nested select returns it.
const member = (id: string, sort: number, m: Record<string, unknown>) => ({
  id,
  sort,
  avatar: '🙂',
  conditions: [],
  commute_mode: 'none',
  commute_start: null,
  commute_minutes: null,
  commute_km: null,
  activity: 'none',
  activity_start: null,
  activity_minutes: null,
  daytime_indoors: 'home',
  ...m,
})
const family = (prefix: string) => ({
  id: `${prefix}0000000-0000-4000-8000-000000000000`,
  lat: 28.65,
  lon: 77.32,
  cooking_fuel: 'lpg_png',
  indoor_sources: ['incense'],
  members: [
    member(`${prefix}-riya`, 0, {
      nickname: 'Riya',
      age_group: '18_59',
      commute_mode: 'auto',
      commute_start: '08:30:00',
      commute_minutes: 45,
      commute_km: 8,
      daytime_indoors: 'office',
    }),
    member(`${prefix}-aarav`, 1, {
      nickname: 'Aarav',
      age_group: '5_12',
      activity: 'play',
      activity_start: '17:00:00',
      activity_minutes: 60,
      daytime_indoors: 'school',
    }),
    member(`${prefix}-dadi`, 2, {
      nickname: 'Dadi',
      age_group: '60_plus',
      conditions: ['asthma_copd'],
      activity: 'walk',
      activity_start: '06:30:00',
      activity_minutes: 40,
    }),
    member(`${prefix}-kabir`, 3, {
      nickname: 'Kabir',
      age_group: '13_17',
      activity: 'sports',
      activity_start: '16:00:00',
      activity_minutes: 90,
      daytime_indoors: 'school',
    }),
  ],
  rooms: [
    {
      id: `${prefix}-r1`,
      sort: 0,
      name: 'Bedroom',
      kind: 'bedroom',
      area_m2: 12,
      height_m: 3,
      purifier_cadr: 250,
      window_habit: 'mostly_closed',
    },
    {
      id: `${prefix}-r2`,
      sort: 1,
      name: "Dadi's room",
      kind: 'bedroom',
      area_m2: 10,
      height_m: 3,
      purifier_cadr: null,
      window_habit: 'open_morning',
    },
    {
      id: `${prefix}-r3`,
      sort: 2,
      name: 'Living',
      kind: 'living',
      area_m2: 20,
      height_m: 3,
      purifier_cadr: null,
      window_habit: 'open_often',
    },
  ],
})
const A = family('a')
const B = family('b')

const db = vi.hoisted(() => ({
  households: new Map<string, unknown>(),
  plans: [] as Record<string, unknown>[],
  upserts: [] as Record<string, unknown>[],
}))
function query(table: string) {
  const filters: Record<string, unknown> = {}
  let upserted: Record<string, unknown> | null = null
  const q = {
    select: () => q,
    eq: (column: string, value: unknown) => {
      filters[column] = value
      return q
    },
    upsert: (row: Record<string, unknown>) => {
      upserted = { id: `plan-${db.upserts.length + 1}`, created_at: '2026-11-29T07:00:00+00:00', ...row }
      db.upserts.push(upserted)
      db.plans.push(upserted)
      return q
    },
    maybeSingle: async () => {
      if (upserted) return { data: { id: upserted.id }, error: null }
      if (table === 'households') return { data: db.households.get(String(filters.id)) ?? null, error: null }
      const hit = db.plans.find(p => Object.entries(filters).every(([k, v]) => p[k] === v))
      return { data: hit ?? null, error: null }
    },
  }
  return q
}
vi.mock('../../lib/server/supabase', () => ({
  createSupabase: () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    from: query,
  }),
}))

/** A valid Gemini answer for whatever input it gets: each member gets a candidate no earlier member got. */
function answer(input: PlanInput) {
  const used = new Set<string>()
  const members = input.members.map(m => {
    const pick = m.candidateActions.find(a => !used.has(a.id)) ?? m.candidateActions[0]
    if (pick) used.add(pick.id)
    const items = pick
      ? [{ actionId: pick.id, kind: 'do', text: `${m.nickname}, try this today`, why: `It fits ${m.nickname}'s day.` }]
      : []
    return { key: m.key, summary: `A plan for ${m.nickname}.`, slots: [{ slot: 'morning', items }] }
  })
  return {
    headline: 'Small changes, cleaner breaths today',
    members,
    household: input.householdActions
      .slice(0, 2)
      .map(a => ({ actionId: a.id, text: 'Do this at home', why: 'Less smoke indoors.' })),
  }
}
const inputOf = (call: unknown[]) =>
  JSON.parse(String((call[0] as { contents: string }).contents).split('\n\n')[0] ?? '') as PlanInput
const reply = (body: unknown) => ({ text: JSON.stringify(body), candidates: [{ finishReason: 'STOP' }] })
const valid = () =>
  generateContent.mockImplementation(async (req: { contents: string }) => reply(answer(inputOf([req]))))

async function plan(body: Record<string, unknown>) {
  const { POST } = await import('../../app/api/plan/route')
  const req = new NextRequest('http://localhost/api/plan', {
    method: 'POST',
    body: JSON.stringify({ lang: 'en', ...body }),
  })
  const get = req.headers.get.bind(req.headers)
  req.headers.get = (name: string) => {
    if (cache.inside) throw new Error('request headers read inside unstable_cache')
    return get(name)
  }
  const res = await POST(req)
  return { res, body: res.ok ? PlanResponse.parse(await res.json()) : await res.json() }
}
const ids = (p: PlanResponse, i: number) => p.members[i]?.slots.flatMap(s => s.items.map(x => x.actionId)) ?? []

beforeEach(() => {
  vi.resetModules() // fresh per-instance Gemini state
  Object.assign(env, { GEMINI_API_KEY: 'test-key', GEMINI_DAILY_CAP: 1000 })
  cache.map.clear()
  Object.assign(db, {
    households: new Map([
      [A.id, A],
      [B.id, B],
    ]),
    plans: [],
    upserts: [],
  })
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-11-29T12:30:00+05:30'))
  vi.spyOn(console, 'log').mockImplementation(() => {})
  valid()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  generateContent.mockReset()
})

describe('POST /api/plan', () => {
  it('valid Gemini output → a gemini plan with this household ids, lib/core impacts and budgets, stored in plans', async () => {
    const { res, body } = await plan({ householdId: A.id })
    expect(res.status).toBe(200)
    expect(body).toMatchObject({
      generatedBy: 'gemini',
      model: 'gemini-3.8-flash',
      fallbackReason: null,
      aiAvailable: true,
      cached: false,
      planId: 'plan-1',
      air: { band: 'very_poor', aqi: 312 },
    })
    expect(body.members.map((m: { memberId: string }) => m.memberId)).toEqual([
      'a-riya',
      'a-aarav',
      'a-dadi',
      'a-kabir',
    ])
    const first = body.members[0].slots[0].items[0]
    expect(first.impact.exposureQuantified ? first.impact.deltaCig : -1).toBeLessThan(0)
    expect(body.members[0].budget.cigToday).toBeGreaterThan(0)
    expect(db.upserts).toEqual([
      expect.objectContaining({ household_id: A.id, for_date: '2026-11-29', generated_by: 'gemini', lang: 'en' }),
    ])
    // Gemini saw positional keys only, never database ids.
    expect(JSON.stringify(generateContent.mock.calls[0]?.[0])).not.toMatch(/a-riya|a0000000/)
  })

  it('two members get different items on both the Gemini and the rules path', async () => {
    const gemini = (await plan({ householdId: A.id })).body
    expect(ids(gemini, 0)).not.toEqual(ids(gemini, 1))
    env.GEMINI_API_KEY = undefined
    vi.resetModules()
    const rules = (await plan({ householdId: A.id, force: true })).body
    expect(rules.generatedBy).toBe('rules')
    expect(ids(rules, 0)).not.toEqual(ids(rules, 1))
    expect(rules.members[0].slots[0].items[0].why).toContain('Riya')
  })

  it('bad actionId → retry → rules (invalid_output); the rules plan is neither cached nor stored', async () => {
    generateContent.mockImplementation(async (req: { contents: string }) => {
      const out = answer(inputOf([req]))
      at(at(at(out.members[1]).slots[0]).items[0]).actionId = 'commute_metro' // not Aarav's
      return reply(out)
    })
    const { body } = await plan({ householdId: A.id })
    expect(body).toMatchObject({
      generatedBy: 'rules',
      fallbackReason: 'invalid_output',
      planId: null,
      model: null,
      cached: false,
    })
    expect(generateContent).toHaveBeenCalledTimes(2)
    expect(db.upserts).toEqual([])
    valid()
    expect((await plan({ householdId: A.id })).body.generatedBy).toBe('gemini') // nothing was cached
  })

  it('partial validation (one member) → the whole plan falls back', async () => {
    generateContent.mockImplementation(async (req: { contents: string }) => {
      const out = answer(inputOf([req]))
      at(out.members[3]).summary = 'Kabir breathes 3 cigarettes'
      return reply(out)
    })
    const { body } = await plan({ householdId: A.id })
    expect(body.generatedBy).toBe('rules')
    expect(body.members.every((m: { summary: string }) => !m.summary.startsWith('A plan for'))).toBe(true)
  })

  it('Gemini hangs → the rules plan in < 13 s (timeout)', async () => {
    generateContent.mockReturnValue(new Promise(() => {}))
    await import('../../app/api/plan/route') // load first: only Gemini's wait should run on the fake clock
    const started = Date.now()
    const pending = plan({ householdId: A.id })
    await vi.advanceTimersByTimeAsync(12000)
    const { body } = await pending
    expect(body).toMatchObject({ generatedBy: 'rules', fallbackReason: 'timeout' })
    expect(Date.now() - started).toBeLessThan(13000)
  })

  it.each([
    [
      (): void => void generateContent.mockRejectedValue(new ApiError({ status: 429, message: 'busy' })),
      'upstream_busy',
      true,
    ],
    [
      (): void => void generateContent.mockRejectedValue(new ApiError({ status: 503, message: 'overloaded' })),
      'upstream',
      true,
    ],
    [
      (): void => void generateContent.mockRejectedValue(new ApiError({ status: 403, message: 'denied' })),
      'unavailable',
      false,
    ],
    [(): void => void (env.GEMINI_API_KEY = undefined), 'unavailable', false],
    [(): void => void (env.GEMINI_DAILY_CAP = 0), 'cap', false],
  ] as const)('fallbackReason %#: %s (aiAvailable %s)', async (arrange, reason, available) => {
    arrange()
    const { body } = await plan({ householdId: A.id })
    expect(body).toMatchObject({ generatedBy: 'rules', fallbackReason: reason, aiAvailable: available })
  })

  it('a stored plan is served from plans; force: true bypasses it, calls Gemini and upserts', async () => {
    await plan({ householdId: A.id })
    const again = (await plan({ householdId: A.id })).body
    expect(again).toMatchObject({ generatedBy: 'gemini', cached: true, planId: 'plan-1' })
    expect(generateContent).toHaveBeenCalledTimes(1)
    const forced = (await plan({ householdId: A.id, force: true })).body
    expect(forced).toMatchObject({ generatedBy: 'gemini', cached: false, planId: 'plan-2' })
    expect(generateContent).toHaveBeenCalledTimes(2)
    expect(db.upserts).toHaveLength(2)
  })

  it("a shared-cache plan served to a second household with the same input carries that household's member ids", async () => {
    await plan({ householdId: A.id })
    const { body } = await plan({ householdId: B.id })
    expect(generateContent).toHaveBeenCalledTimes(1)
    expect(body).toMatchObject({ generatedBy: 'gemini', cached: true })
    expect(body.members.map((m: { memberId: string }) => m.memberId)).toEqual([
      'b-riya',
      'b-aarav',
      'b-dadi',
      'b-kabir',
    ])
  })

  it('a different language is a different input (no shared plan)', async () => {
    await plan({ householdId: A.id })
    expect(generateContent).toHaveBeenCalledTimes(1)
    await plan({ householdId: B.id, lang: 'hi' }) // reaches Gemini (the English mock answer is then retried)
    expect(generateContent.mock.calls.length).toBeGreaterThan(1)
  })

  it("404 for another sign-in's household; 400 for a bad body", async () => {
    const { res, body } = await plan({ householdId: 'c0000000-0000-4000-8000-000000000000' })
    expect(res.status).toBe(404)
    expect(body.code).toBe('NOT_FOUND')
    expect((await plan({ householdId: 'nope' })).res.status).toBe(400)
  })
})

describe('input_hash', () => {
  // AI.md §1 / PLAN AG-8: the hash covers names, routines, rooms, band, lang and IST date. The air source's name and its
  // hourly observed stamp are labels for Gemini, not inputs: hashing them split the cache every hour (29 Nov review).
  const row = HouseholdRow.parse(A)
  const airWith = (over: Partial<typeof source>, band: AirResponse['now']['band'] = AIR.now.band) => ({
    air: { ...AIR, now: { ...AIR.now, band, source: { ...source, ...over } } },
    day: DAY,
  })
  const hash = (air: ReturnType<typeof airWith>, lang: 'en' | 'hi' = 'en', date = '2026-11-29') =>
    buildPlanContext(row, air, lang, date, 12).hash

  it('stays the same when only the source name or observed time changes', () => {
    const base = hash(airWith({}))
    expect(hash(airWith({ observedAt: '2026-11-29T12:00:00+05:30' }))).toBe(base)
    expect(hash(airWith({ name: 'CPCB · ITO' }))).toBe(base)
  })

  it('changes with the band, the language and the IST date', () => {
    const base = hash(airWith({}))
    expect(hash(airWith({}, 'poor'))).not.toBe(base)
    expect(hash(airWith({}), 'hi')).not.toBe(base)
    expect(hash(airWith({}), 'en', '2026-11-30')).not.toBe(base)
  })

  it('still gives Gemini the source and observed time', () => {
    expect(buildPlanContext(row, airWith({}), 'en', '2026-11-29', 12).input.air).toMatchObject({
      source: source.name,
      observedAt: source.observedAt,
    })
  })
})
