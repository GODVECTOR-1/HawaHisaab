import type { ActionRoom } from '../../lib/core/actions'
import { RoomDraft, type HouseholdDraft, type MemberDraft } from '../../lib/core/schemas'

const none = {
  commuteMode: 'none',
  commuteStart: null,
  commuteMinutes: null,
  commuteKm: null,
  activity: 'none',
  activityStart: null,
  activityMinutes: null,
} as const

/** The example family from docs/DATABASE.md. */
export const riya: MemberDraft = {
  ...none,
  nickname: 'Riya',
  avatar: '👩',
  ageGroup: '18_59',
  conditions: [],
  commuteMode: 'auto',
  commuteStart: '08:30',
  commuteMinutes: 45,
  daytimeIndoors: 'office',
}
export const aarav: MemberDraft = {
  ...none,
  nickname: 'Aarav',
  avatar: '🧒',
  ageGroup: '5_12',
  conditions: [],
  activity: 'play',
  activityStart: '17:00',
  activityMinutes: 60,
  daytimeIndoors: 'school',
}
export const dadi: MemberDraft = {
  ...none,
  nickname: 'Dadi',
  avatar: '👵',
  ageGroup: '60_plus',
  conditions: ['asthma_copd'],
  activity: 'walk',
  activityStart: '06:30',
  activityMinutes: 40,
  daytimeIndoors: 'home',
}
export const kabir: MemberDraft = {
  ...none,
  nickname: 'Kabir',
  avatar: '🏏',
  ageGroup: '13_17',
  conditions: [],
  activity: 'sports',
  activityStart: '16:00',
  activityMinutes: 90,
  daytimeIndoors: 'school',
}

export const rooms: ActionRoom[] = [
  {
    id: 'r1',
    name: 'Bedroom',
    kind: 'bedroom',
    areaM2: 12,
    heightM: 3,
    purifierCadr: 250,
    windowHabit: 'mostly_closed',
  },
  {
    id: 'r2',
    name: "Dadi's room",
    kind: 'bedroom',
    areaM2: 10,
    heightM: 3,
    purifierCadr: null,
    windowHabit: 'open_morning',
  },
  { id: 'r3', name: 'Living', kind: 'living', areaM2: 20, heightM: 3, purifierCadr: null, windowHabit: 'open_often' },
]

export const exampleFamily: HouseholdDraft = {
  name: 'My family',
  lat: 28.65,
  lon: 77.32,
  placeLabel: 'Anand Vihar, Delhi',
  lang: 'en',
  cookingFuel: 'lpg_png',
  indoorSources: ['incense'],
  members: [riya, aarav, dadi, kabir],
  rooms: rooms.map(room => RoomDraft.parse(room)), // parse drops the id
}

/** A Delhi winter day (µg/m³ by IST hour): dirty nights and mornings, a cleaner mid-afternoon. */
export const delhiDay = [
  215, 222, 228, 224, 210, 196, 188, 199, 207, 192, 170, 148, 126, 108, 96, 99, 112, 134, 162, 189, 206, 218, 226, 220,
]
export const flat = (value: number) => new Array<number>(24).fill(value)
