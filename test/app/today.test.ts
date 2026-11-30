import { describe, expect, it } from 'vitest'
import { hourStrip, indoorCard, planMembers } from '../../app/(app)/today/_lib/today'
import type { Household } from '../../lib/app-data'
import type { AirResponse, PlanResponse } from '../../lib/core/schemas'
import { exampleFamily } from '../../lib/example-family'

const household = {
  ...exampleFamily,
  id: 'h1',
  lat: 28.65,
  lon: 77.32,
  placeLabel: 'Delhi',
  lang: 'en',
  members: exampleFamily.members.map((m, i) => ({ ...m, id: `m${i}` })),
  rooms: exampleFamily.rooms.map((r, i) => ({ ...r, id: `r${i}` })),
} as unknown as Household
const impact = { deltaCig: -0.9, deltaPct: -10 }
const move = (text: string) => ({ actionId: 'commute_metro', kind: 'do', text, why: '', impact })
const plan = {
  members: [
    {
      memberId: 'm0',
      summary: 'Calm day',
      budget: { cigToday: 1 },
      slots: [{ slot: 'morning', items: [move('Metro')] }],
    },
    { memberId: 'gone', summary: '', budget: { cigToday: 1 }, slots: [] }, // removed from the household since
  ],
} as unknown as PlanResponse

describe('Today helpers', () => {
  it('planMembers keeps members still in the household, each with their top move', () => {
    expect(planMembers(null, household)).toEqual([])
    const rows = planMembers(plan, household)
    expect(rows.map(r => [r.memberId, r.person.nickname, r.best?.text])).toEqual([
      ['m0', household.members[0]?.nickname, 'Metro'],
    ])
  })

  it('hourStrip: 24 HH:mm points and clean windows as index spans; a window outside the strip is dropped', () => {
    const outlook = Array.from({ length: 30 }, (_, h) => ({
      time: `2026-11-29T${String(h % 24).padStart(2, '0')}:00+05:30`,
      aqi: 100,
    }))
    const cleanWindows = [
      { start: '03:00', end: '06:00', leastBad: false },
      { start: '07:30', end: '08:00', leastBad: true },
    ]
    const { points, windows } = hourStrip({ outlook, cleanWindows } as unknown as AirResponse)
    expect(points).toHaveLength(24)
    expect(points[3]?.time).toBe('03:00')
    expect(windows).toEqual([{ start: 3, end: 6, leastBad: false }])
    expect(hourStrip(null)).toEqual({ points: [], windows: [] })
  })

  it('indoorCard uses the first bedroom, else the first room, else the default 12 m² home', () => {
    const today = Array.from({ length: 24 }, () => 120)
    const noon = new Date('2026-11-29T12:00:00+05:30')
    const bedroom = household.rooms.find(r => r.kind === 'bedroom')
    expect(indoorCard(household, today, noon).room).toBe(bedroom)
    const empty = indoorCard({ ...household, rooms: [] }, today, noon)
    expect(empty.room).toBeNull()
    expect(typeof empty.ventilateNow).toBe('boolean')
  })
})
