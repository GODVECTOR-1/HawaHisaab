import { describe, expect, it } from 'vitest'
import { ApiError, errorCopy } from '../lib/api'
import { baseScenario, evaluate } from '../lib/core/actions'
import { toBudget } from '../lib/core/dose'
import type { AirResponse, PlanResponse } from '../lib/core/schemas'
import { exampleFamily } from '../lib/example-family'
import { bySort, HouseholdRow, toMember, toRoom } from '../lib/household-row'
import { buildPlanContext } from '../lib/server/plan-input'
import { badgeProps, compass, topMoves } from '../lib/ui-format'

const DAY = [
  215, 222, 228, 224, 210, 196, 188, 199, 207, 192, 170, 148, 126, 108, 96, 99, 112, 134, 162, 189, 206, 218, 226, 220,
]

// The example family as Supabase returns it after create_household.
const row = HouseholdRow.parse({
  id: 'h1',
  lat: 28.65,
  lon: 77.32,
  place_label: 'Delhi',
  lang: 'en',
  cooking_fuel: exampleFamily.cookingFuel,
  indoor_sources: exampleFamily.indoorSources,
  members: exampleFamily.members.map((m, i) => ({
    id: `m-${i}`,
    sort: i,
    nickname: m.nickname,
    avatar: m.avatar,
    age_group: m.ageGroup,
    conditions: m.conditions,
    commute_mode: m.commuteMode,
    commute_start: m.commuteStart && `${m.commuteStart}:00`,
    commute_minutes: m.commuteMinutes,
    commute_km: m.commuteKm,
    activity: m.activity,
    activity_start: m.activityStart && `${m.activityStart}:00`,
    activity_minutes: m.activityMinutes,
    daytime_indoors: m.daytimeIndoors,
  })),
  rooms: exampleFamily.rooms.map((r, i) => ({
    id: `r-${i}`,
    sort: i,
    name: r.name,
    kind: r.kind,
    area_m2: r.areaM2,
    height_m: r.heightM,
    purifier_cadr: r.purifierCadr,
    window_habit: r.windowHabit,
  })),
})

describe('browser What-If vs server plan', () => {
  it("starts from the plan's budgets: same rows, same air series, same lib/core day model", () => {
    const source = {
      kind: 'cpcb_station' as const,
      name: 'CPCB · Anand Vihar',
      distanceKm: 1,
      observedAt: '2026-11-29T11:00:00+05:30',
      stale: false,
    }
    const air: AirResponse = {
      location: { lat: 28.65, lon: 77.32, label: '' },
      now: { aqi: 300, band: 'poor', dominant: 'pm25', pm25: 117, source },
      outlook: [],
      cleanWindows: [],
      weather: null,
      today: DAY,
      updatedAt: '',
    }
    const server = buildPlanContext(row, { air, day: DAY }, 'en', '2026-11-29', 12)
    const rooms = bySort(row.rooms).map(r => ({ id: r.id, ...toRoom(r) }))
    const context = { hourlyOutdoorPm25: DAY, fromHour: 12 }
    for (const [i, m] of bySort(row.members).entries()) {
      expect(toBudget(evaluate(baseScenario(toMember(m)), rooms, context)), m.nickname).toEqual(
        server.members[i]?.budget,
      )
    }
  })
})

describe('ui-format', () => {
  const impact = (deltaCig: number) => ({
    deltaCig,
    deltaPct: null,
    deltaUg: null,
    exposureQuantified: true,
    co2Mode: 'none' as const,
    deltaCo2g: null,
    co2Direction: null,
  })
  const item = (actionId: string, text: string, deltaCig: number, kind: 'do' | 'avoid' = 'do') => ({
    actionId,
    kind,
    text,
    why: '',
    impact: impact(deltaCig),
  })
  const member = (memberId: string, items: ReturnType<typeof item>[]) => ({
    memberId,
    summary: '',
    budget: { cigToday: 1, ugToday: 1, twa: 1 },
    slots: [{ slot: 'evening' as const, items }],
  })

  it("topMoves: each member's best 'do', preferring one an earlier member doesn't already show", () => {
    const purifier = item('purifier_bedroom_night', 'Run the purifier in Bedroom', -1.1)
    const plan = {
      members: [
        member('riya', [purifier, item('commute_metro', 'Take the metro', -0.3)]),
        member('aarav', [purifier, item('outdoor_to_indoor', 'Play indoors', -0.1)]),
        member('kabir', [purifier]),
      ],
    } as unknown as PlanResponse
    const moves = topMoves(plan)
    expect([...moves.values()].map(m => m?.actionId)).toEqual([
      'purifier_bedroom_night',
      'outdoor_to_indoor',
      'purifier_bedroom_night',
    ])
    const avoidOnly = {
      members: [member('dadi', [item('no_incense', 'Skip incense', 0, 'avoid')])],
    } as unknown as PlanResponse
    expect(topMoves(avoidOnly).get('dadi')).toBeUndefined()
  })

  it('compass and badge props', () => {
    expect([0, 44, 46, 315, 359, 720, -45].map(compass)).toEqual(['N', 'NE', 'NE', 'NW', 'N', 'N', 'NW'])
    const badge = badgeProps(
      {
        kind: 'cpcb_station',
        name: 'CPCB · Anand Vihar, Delhi - DPCC',
        distanceKm: 0.5,
        observedAt: '2026-11-29T12:00:00+05:30',
        stale: false,
      },
      'en',
    )
    expect(badge).toEqual({
      kind: 'cpcb_station',
      name: 'Anand Vihar, Delhi - DPCC',
      distanceKm: 0.5,
      observedAt: '12:00 pm',
      stale: false,
    })
  })
})

describe('errorCopy', () => {
  const t = (key: string, vars?: Record<string, string | number>) => (vars ? `${key} ${JSON.stringify(vars)}` : key)
  const problem = (code: string, retryAfter?: number) =>
    ({
      type: '',
      title: '',
      status: 429,
      detail: '',
      code,
      fix: '',
      requestId: 'r',
      ...(retryAfter ? { retryAfter } : {}),
    }) as never

  it('maps each failure to UI copy; 429 names the wait in minutes', () => {
    expect(errorCopy(new ApiError(429, problem('RATE_LIMITED', 125)), t)).toBe('today.rateLimited {"minutes":3}')
    expect(errorCopy(new ApiError(502, problem('AIR_UNAVAILABLE')), t)).toBe('today.noAir')
    expect(errorCopy(new ApiError(0, null), t)).toBe('common.offline')
    expect(errorCopy(new ApiError(500, problem('INTERNAL')), t)).toBe('common.genericError')
    expect(errorCopy(new Error('x'), t)).toBe('common.genericError')
  })
})
