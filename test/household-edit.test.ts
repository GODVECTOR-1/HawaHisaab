// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AirResponse, PlanResponse } from '../lib/core/schemas'
import { exampleFamily } from '../lib/example-family'
import { shareText } from '../lib/ui-format'

// A fake Supabase that records every write in order; members table starts with Riya (m1) and Aarav (m2).
const calls = vi.hoisted(() => [] as string[])
const rows = vi.hoisted(
  () => ({ members: [{ id: 'm1' }, { id: 'm2' }], rooms: [{ id: 'r1' }] }) as Record<string, { id: string }[]>,
)
vi.mock('../lib/supabase/client', () => ({
  supabase: () => ({
    from: (table: string) => {
      let op = ''
      const q = {
        select: () => ((op = 'select'), q),
        update: (row: Record<string, unknown>) => (
          (op = `update ${table} ${String(row.nickname ?? row.name ?? row.place_label ?? '')}`),
          q
        ),
        insert: (row: Record<string, unknown>) => (
          calls.push(`insert ${table} ${String(row.nickname ?? row.name)} sort ${String(row.sort)}`),
          Promise.resolve({ error: null })
        ),
        delete: () => ((op = `delete ${table}`), q),
        eq: (_: string, v: string) =>
          op === 'select'
            ? Promise.resolve({ data: rows[table], error: null })
            : (calls.push(`${op} ${v}`), Promise.resolve({ error: null })),
        in: (_: string, ids: string[]) => (calls.push(`${op} ${ids.join(',')}`), Promise.resolve({ error: null })),
      }
      return q
    },
    auth: { signOut: async () => calls.push('signOut') },
  }),
}))

beforeEach(() => {
  calls.length = 0
})

describe('saveHousehold', () => {
  it('updates kept rows in order, inserts new ones, deletes removed ones last', async () => {
    const { saveHousehold } = await import('../lib/household-edit')
    const [riya, , dadi] = exampleFamily.members
    const [bedroom] = exampleFamily.rooms
    if (!riya || !dadi || !bedroom) throw new Error('fixture')
    await saveHousehold('h1', {
      name: 'My family',
      lat: 28.65,
      lon: 77.23,
      placeLabel: 'Delhi',
      lang: 'en',
      cookingFuel: 'lpg_png',
      indoorSources: [],
      members: [
        { ...dadi, id: undefined },
        { ...riya, id: 'm1' },
      ],
      rooms: [{ ...bedroom, id: 'r1' }],
    })
    expect(calls).toEqual([
      'update households Delhi h1',
      'insert members Dadi sort 0',
      'update members Riya m1',
      'delete members m2',
      'update rooms Bedroom r1',
    ])
  })

  it("deleteHousehold deletes the household (cascade), clears this device's cached air and habits, and signs out", async () => {
    const { deleteHousehold } = await import('../lib/household-edit')
    for (const key of ['hh-last-air', 'hh-habits-m1', 'hh-theme']) localStorage.setItem(key, '1')
    await deleteHousehold('h1')
    expect(calls).toEqual(['delete households h1', 'signOut'])
    // This device's traces go too; the theme stays.
    expect(Object.keys(localStorage)).toEqual(['hh-theme'])
  })
})

describe('shareText', () => {
  const t = (key: string, vars: Record<string, string | number> = {}) => `${key} ${JSON.stringify(vars)}`
  const air = {
    now: { aqi: 291, band: 'poor', source: { name: 'CPCB · Anand Vihar', observedAt: '2026-11-29T11:00:00+05:30' } },
  } as unknown as AirResponse
  const impact = {
    deltaCig: -0.9,
    deltaPct: -10,
    deltaUg: -100,
    exposureQuantified: true,
    co2Mode: 'none',
    deltaCo2g: null,
    co2Direction: null,
  } as const
  const plan = {
    headline: 'Small changes today',
    members: [
      {
        memberId: 'm1',
        summary: '',
        budget: { cigToday: 1, ugToday: 1, twa: 1 },
        slots: [
          {
            slot: 'morning',
            items: [{ actionId: 'commute_metro', kind: 'do', text: 'Take the metro', why: '', impact }],
          },
        ],
      },
    ],
  } as unknown as PlanResponse

  it('air with source and time, headline, each top move with the member name, the URL', () => {
    const text = shareText({ air, plan, names: new Map([['m1', 'Riya']]), lang: 'en', url: 'https://example.test', t })
    expect(text.split('\n')).toEqual([
      'share.air {"aqi":291,"band":"bands.poor {}","source":"CPCB · Anand Vihar","time":"11:00 am"}',
      'Small changes today',
      '• Riya: Take the metro',
      'share.via {"url":"https://example.test"}',
    ])
  })

  it('works before the plan and without an AQI', () => {
    const noAqi = { now: { ...air.now, aqi: null } } as unknown as AirResponse
    const text = shareText({ air: noAqi, plan: null, names: new Map(), lang: 'hi', url: 'u', t })
    expect(text).toMatch(/^share\.airNoAqi .*सुबह 11:00 बजे.*\nshare\.via/)
  })
})
