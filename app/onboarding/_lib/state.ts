import type { HouseholdDraft, MemberDraft, Place, RoomDraft } from '@/lib/core/schemas'
import type { EditDraft } from '@/lib/household-edit'

// Onboarding form state: the draft household plus search, saving and error UI state, and the reducer that updates it.

/** "Name, State" for a geocoding result. */
export const placeLabel = (place: Place) => (place.admin1 ? `${place.name}, ${place.admin1}` : place.name)

export const blankMember = (): MemberDraft => ({
  nickname: '',
  avatar: '🙂',
  ageGroup: '18_59',
  conditions: [],
  commuteMode: 'none',
  commuteStart: null,
  commuteMinutes: null,
  commuteKm: null,
  activity: 'none',
  activityStart: null,
  activityMinutes: null,
  daytimeIndoors: 'home',
})
export const blankRoom = (): RoomDraft => ({
  name: '',
  kind: 'bedroom',
  areaM2: 14,
  heightM: 2.8,
  purifierCadr: null,
  windowHabit: 'mostly_closed',
})
export type State = {
  step: number
  draft: EditDraft
  query: string
  search: Place[]
  searching: boolean
  busy: boolean
  error: string
  locationMessage: string
  expanded: number | null
}
export type Action =
  | { type: 'step'; step: number }
  | { type: 'patch'; patch: Partial<HouseholdDraft> }
  | { type: 'restore'; draft: EditDraft }
  | { type: 'query'; query: string }
  | { type: 'results'; search: Place[] }
  | { type: 'searching' }
  | { type: 'busy'; busy: boolean }
  | { type: 'error'; error: string }
  | { type: 'location'; lat: number; lon: number; label: string }
  | { type: 'locationMessage'; message: string }
  | { type: 'member'; index: number; value: MemberDraft }
  | { type: 'members'; members: MemberDraft[] }
  | { type: 'rooms'; rooms: RoomDraft[] }
  | { type: 'expanded'; index: number | null }
export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'step':
      return { ...state, step: action.step, error: '' }
    case 'patch':
      return { ...state, draft: { ...state.draft, ...action.patch } }
    case 'restore':
      return { ...state, draft: action.draft, expanded: null }
    case 'query':
      return { ...state, query: action.query }
    case 'results':
      return { ...state, search: action.search, searching: false }
    case 'searching':
      return { ...state, searching: true }
    case 'busy':
      return { ...state, busy: action.busy }
    case 'error':
      return { ...state, error: action.error }
    case 'location':
      return {
        ...state,
        draft: { ...state.draft, lat: action.lat, lon: action.lon, placeLabel: action.label },
        locationMessage: '',
      }
    case 'locationMessage':
      return { ...state, locationMessage: action.message }
    case 'member':
      return {
        ...state,
        draft: {
          ...state.draft,
          members: state.draft.members.map((item, i) => (i === action.index ? action.value : item)),
        },
      }
    case 'members':
      return { ...state, draft: { ...state.draft, members: action.members } }
    case 'rooms':
      return { ...state, draft: { ...state.draft, rooms: action.rooms } }
    case 'expanded':
      return { ...state, expanded: action.index }
  }
}
