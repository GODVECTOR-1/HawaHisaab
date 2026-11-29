import type { HouseholdDraft } from './core/schemas'

/**
 * "Use an example family" (docs/DATABASE.md): fills the family and home forms only. Everything stays editable and
 * the household is saved with the person's own location, like any other. Not a demo mode.
 */
export const exampleFamily: Pick<HouseholdDraft, 'members' | 'rooms' | 'cookingFuel' | 'indoorSources'> = {
  members: [
    {
      nickname: 'Riya',
      avatar: '👩',
      ageGroup: '18_59',
      conditions: [],
      commuteMode: 'auto',
      commuteStart: '08:30',
      commuteMinutes: 45,
      commuteKm: 8,
      activity: 'none',
      activityStart: null,
      activityMinutes: null,
      daytimeIndoors: 'office',
    },
    {
      nickname: 'Aarav',
      avatar: '🧒',
      ageGroup: '5_12',
      conditions: [],
      commuteMode: 'none',
      commuteStart: null,
      commuteMinutes: null,
      commuteKm: null,
      activity: 'play',
      activityStart: '17:00',
      activityMinutes: 60,
      daytimeIndoors: 'school',
    },
    {
      nickname: 'Dadi',
      avatar: '👵',
      ageGroup: '60_plus',
      conditions: ['asthma_copd'],
      commuteMode: 'none',
      commuteStart: null,
      commuteMinutes: null,
      commuteKm: null,
      activity: 'walk',
      activityStart: '06:30',
      activityMinutes: 40,
      daytimeIndoors: 'home',
    },
    {
      nickname: 'Kabir',
      avatar: '🏏',
      ageGroup: '13_17',
      conditions: [],
      commuteMode: 'none',
      commuteStart: null,
      commuteMinutes: null,
      commuteKm: null,
      activity: 'sports',
      activityStart: '16:00',
      activityMinutes: 90,
      daytimeIndoors: 'school',
    },
  ],
  rooms: [
    // "Medium purifier" = the onboarding form's medium preset (CADR 180 m³/h).
    { name: 'Bedroom', kind: 'bedroom', areaM2: 12, heightM: 2.8, purifierCadr: 180, windowHabit: 'mostly_closed' },
    { name: "Dadi's room", kind: 'bedroom', areaM2: 10, heightM: 2.8, purifierCadr: null, windowHabit: 'open_morning' },
    { name: 'Living', kind: 'living', areaM2: 20, heightM: 2.8, purifierCadr: null, windowHabit: 'open_often' },
  ],
  cookingFuel: 'lpg_png',
  indoorSources: ['incense'],
}
