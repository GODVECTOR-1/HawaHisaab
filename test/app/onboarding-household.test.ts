import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EditDraft } from '../../lib/household-edit'
import { exampleFamily } from '../../lib/example-family'
import {
  createHousehold,
  isRateLimited,
  loadSavedHousehold,
  named,
  updateHousehold,
} from '../../app/onboarding/_lib/household'

// A fake Supabase client and saveHousehold behind the real onboarding save helpers.
const db = vi.hoisted(() => ({
  session: null as object | null,
  signInError: null as object | null,
  rpc: vi.fn(),
  row: null as unknown,
}))
vi.mock('../../lib/supabase/client', () => ({
  supabase: () => ({
    auth: {
      getSession: async () => ({ data: { session: db.session } }),
      signInAnonymously: async () => ({ error: db.signInError }),
    },
    rpc: db.rpc,
    from: () => ({ select: () => ({ maybeSingle: async () => ({ data: db.row }) }) }),
  }),
}))
const saveHousehold = vi.hoisted(() => vi.fn())
vi.mock('../../lib/household-edit', () => ({ saveHousehold }))

const first = exampleFamily.members[0]
if (!first) throw new Error('example family has members')
const draft = (): EditDraft => ({
  ...exampleFamily,
  name: 'My family',
  lat: 28.61,
  lon: 77.21,
  placeLabel: 'Delhi',
  lang: 'en',
  members: [...exampleFamily.members, { ...first, nickname: '  ' }], // the last one has no name
})

beforeEach(() => {
  Object.assign(db, { session: null, signInError: null, row: null })
  db.rpc.mockReset().mockResolvedValue({ error: null })
  saveHousehold.mockReset()
})

describe('onboarding household saves', () => {
  it('named drops unnamed members and rooms', () => {
    expect(named(draft()).members).toHaveLength(exampleFamily.members.length)
  })

  it('create: signs in when needed, then one create_household call with only the named members', async () => {
    await createHousehold(draft(), 'hi')
    const [name, args] = db.rpc.mock.calls[0] ?? []
    expect(name).toBe('create_household')
    expect(args.payload).toMatchObject({ lang: 'hi' })
    expect(args.payload.members).toHaveLength(exampleFamily.members.length)
  })

  it('create: a sign-in or RPC error is thrown, and so is an invalid draft', async () => {
    db.signInError = { status: 429 }
    await expect(createHousehold(draft(), 'en')).rejects.toSatisfy(isRateLimited)
    Object.assign(db, { signInError: null, session: {} })
    db.rpc.mockResolvedValue({ error: new Error('rpc') })
    await expect(createHousehold(draft(), 'en')).rejects.toThrow('rpc')
    await expect(createHousehold({ ...draft(), lat: 999 }, 'en')).rejects.toThrow('invalid draft')
    expect(isRateLimited(new Error('x'))).toBe(false)
  })

  it('load: null without a household; otherwise the row as a draft, sorted, ids kept', async () => {
    expect(await loadSavedHousehold()).toBeNull()
    const member = {
      avatar: '👩',
      age_group: '18_59',
      conditions: [],
      commute_mode: 'metro',
      commute_start: '08:30:00',
      commute_minutes: '40',
      commute_km: null,
      activity: 'none',
      activity_start: null,
      activity_minutes: null,
      daytime_indoors: 'office',
    }
    const room = { name: 'Bedroom', kind: 'bedroom', area_m2: '14', height_m: '2.8', purifier_cadr: null }
    db.row = {
      id: 'h1',
      lat: '28.61',
      lon: '77.21',
      place_label: 'Delhi',
      lang: 'hi',
      cooking_fuel: 'lpg_png',
      indoor_sources: [],
      members: [
        { ...member, id: 'm2', nickname: 'Aarav', sort: 1 },
        { ...member, id: 'm1', nickname: 'Riya', sort: 0 },
      ],
      rooms: [{ ...room, id: 'r1', window_habit: 'mostly_closed', sort: 0 }],
    }
    const saved = await loadSavedHousehold()
    expect(saved?.id).toBe('h1')
    expect(saved?.draft).toMatchObject({ lat: 28.61, placeLabel: 'Delhi', lang: 'hi' })
    expect(saved?.draft.members.map(m => [m.id, m.nickname, m.commuteStart])).toEqual([
      ['m1', 'Riya', '08:30'],
      ['m2', 'Aarav', '08:30'],
    ])
  })

  it('update: saves in place and each named member keeps its id', async () => {
    const d = draft()
    d.members = d.members.map((m, i) => ({ ...m, id: `m${i}` }))
    await updateHousehold('h1', d, 'en')
    const [id, saved] = saveHousehold.mock.calls[0] ?? []
    expect(id).toBe('h1')
    expect(saved.members.map((m: { id?: string }) => m.id)).toEqual(exampleFamily.members.map((_, i) => `m${i}`))
    await expect(updateHousehold('h1', { ...d, lat: 999 }, 'en')).rejects.toThrow('invalid draft')
  })
})
