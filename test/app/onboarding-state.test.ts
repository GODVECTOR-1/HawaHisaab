import { describe, expect, it } from 'vitest'
import {
  blankMember,
  blankRoom,
  initialState,
  initialStep,
  placeLabel,
  reducer,
  type State,
} from '../../app/onboarding/_lib/state'
import { exampleFamily } from '../../lib/example-family'

const start = (): State => ({
  step: 0,
  draft: { ...exampleFamily, members: [blankMember()], rooms: [blankRoom()] } as State['draft'],
  query: '',
  search: [],
  searching: false,
  busy: false,
  error: 'old error',
  locationMessage: 'denied',
  expanded: 0,
})

describe('onboarding reducer', () => {
  it('a step change clears the error', () => {
    expect(reducer(start(), { type: 'step', step: 2 })).toMatchObject({ step: 2, error: '' })
  })

  it('a location sets the place and clears the location message', () => {
    const s = reducer(start(), { type: 'location', lat: 28.6, lon: 77.2, label: 'Delhi' })
    expect(s.draft).toMatchObject({ lat: 28.6, lon: 77.2, placeLabel: 'Delhi' })
    expect(s.locationMessage).toBe('')
  })

  it('results stop the spinner that searching started', () => {
    const searching = reducer(start(), { type: 'searching' })
    expect(searching.searching).toBe(true)
    const done = reducer(searching, {
      type: 'results',
      search: [{ name: 'Pune', lat: 18.5, lon: 73.9 }] as State['search'],
    })
    expect(done).toMatchObject({ searching: false, search: [{ name: 'Pune' }] })
  })

  it('member replaces only that index; members, rooms and patch replace their fields', () => {
    let s = reducer(start(), { type: 'members', members: [blankMember(), blankMember()] })
    s = reducer(s, { type: 'member', index: 1, value: { ...blankMember(), nickname: 'Dadi' } })
    expect(s.draft.members.map(m => m.nickname)).toEqual(['', 'Dadi'])
    s = reducer(s, { type: 'rooms', rooms: [] })
    s = reducer(s, { type: 'patch', patch: { cookingFuel: 'biomass' } })
    expect(s.draft).toMatchObject({ rooms: [], cookingFuel: 'biomass' })
  })

  it('restore swaps the draft and collapses the open member', () => {
    const draft = { ...start().draft, placeLabel: 'Saved' }
    expect(reducer(start(), { type: 'restore', draft })).toMatchObject({
      draft: { placeLabel: 'Saved' },
      expanded: null,
    })
  })

  it('the simple setters each change one field', () => {
    let s = reducer(start(), { type: 'query', query: 'Pu' })
    s = reducer(s, { type: 'busy', busy: true })
    s = reducer(s, { type: 'error', error: 'Save failed' })
    s = reducer(s, { type: 'locationMessage', message: 'Location is off' })
    s = reducer(s, { type: 'expanded', index: 2 })
    expect(s).toMatchObject({
      query: 'Pu',
      busy: true,
      error: 'Save failed',
      locationMessage: 'Location is off',
      expanded: 2,
    })
  })

  it('initialStep: the edited step, else ?step=1–3 clamped (junk is the first step), else the first', () => {
    expect(initialStep('home', '1')).toBe(2)
    expect(initialStep(null, '2')).toBe(1)
    expect(initialStep(null, '9')).toBe(2)
    expect(initialStep(null, 'abc')).toBe(0)
    expect(initialStep(null, null)).toBe(0)
  })

  it('initialState: one blank member, one named bedroom; the search-empty sample pre-fills the query', () => {
    const s = initialState({ step: 1, lang: 'hi', bedroomName: 'Bedroom', sample: 'search-empty' })
    expect(s).toMatchObject({ step: 1, query: 'zz', expanded: 0, draft: { lang: 'hi', rooms: [{ name: 'Bedroom' }] } })
    expect(s.draft.members).toHaveLength(1)
    expect(initialState({ step: 0, lang: 'en', bedroomName: '', sample: null }).query).toBe('')
  })

  it('placeLabel adds the state when there is one', () => {
    expect(placeLabel({ name: 'Pune', admin1: 'Maharashtra' } as never)).toBe('Pune, Maharashtra')
    expect(placeLabel({ name: 'Delhi' } as never)).toBe('Delhi')
  })
})
