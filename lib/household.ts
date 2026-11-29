import { aqiBand, pm25Band } from './aqi'
import { presetFor, simulate, startChoices, type Base } from './simulate-mock'
import type { AirResponse, Band, HouseholdDraft, Impact, PlanItem, PlanResponse } from './types'

// Mock data only. AG-12a swaps these for /api/air, /api/plan and the Supabase household.

export type Place = { name: string; admin1: string | null; lat: number; lon: number }
export const mockPlaces: Place[] = [
  { name: 'Anand Vihar', admin1: 'Delhi', lat: 28.65, lon: 77.32 },
  { name: 'Connaught Place', admin1: 'Delhi', lat: 28.63, lon: 77.22 },
  { name: 'Lucknow', admin1: 'Uttar Pradesh', lat: 26.85, lon: 80.95 },
  { name: 'Mumbai', admin1: 'Maharashtra', lat: 19.08, lon: 72.88 },
  { name: 'Bengaluru', admin1: 'Karnataka', lat: 12.97, lon: 77.59 },
  { name: 'Kolkata', admin1: 'West Bengal', lat: 22.57, lon: 88.36 },
  { name: 'Chennai', admin1: 'Tamil Nadu', lat: 13.08, lon: 80.27 },
  { name: 'Hyderabad', admin1: 'Telangana', lat: 17.38, lon: 78.49 },
  { name: 'Pune', admin1: 'Maharashtra', lat: 18.52, lon: 73.86 },
]
export const placeLabel = (place: Place) => place.admin1 ? `${place.name}, ${place.admin1}` : place.name

export const exampleHousehold: HouseholdDraft = {
  name: 'Aarav household', lat: 28.65, lon: 77.32, placeLabel: 'Anand Vihar, Delhi', lang: 'en', cookingFuel: 'lpg_png', indoorSources: ['incense', 'mosquito_coil'],
  members: [
    { nickname: 'Riya', avatar: '👩', ageGroup: '18_59', conditions: [], commuteMode: 'auto', commuteStart: '08:30', commuteMinutes: 45, commuteKm: 8, activity: 'none', activityStart: null, activityMinutes: null, daytimeIndoors: 'office' },
    { nickname: 'Aarav', avatar: '🧒', ageGroup: '5_12', conditions: [], commuteMode: 'none', commuteStart: null, commuteMinutes: null, commuteKm: null, activity: 'play', activityStart: '17:00', activityMinutes: 60, daytimeIndoors: 'school' },
    { nickname: 'Dadi', avatar: '👵', ageGroup: '60_plus', conditions: ['asthma_copd'], commuteMode: 'none', commuteStart: null, commuteMinutes: null, commuteKm: null, activity: 'walk', activityStart: '06:30', activityMinutes: 40, daytimeIndoors: 'home' },
    { nickname: 'Kabir', avatar: '🏏', ageGroup: '13_17', conditions: [], commuteMode: 'none', commuteStart: null, commuteMinutes: null, commuteKm: null, activity: 'sports', activityStart: '16:00', activityMinutes: 90, daytimeIndoors: 'school' },
  ],
  rooms: [
    { name: 'Bedroom', kind: 'bedroom', areaM2: 14, heightM: 2.8, purifierCadr: 180, windowHabit: 'mostly_closed' },
    { name: 'Living room', kind: 'living', areaM2: 20, heightM: 2.8, purifierCadr: null, windowHabit: 'open_morning' },
  ],
}

/** Timeline block for the Budget page's day bar. Hours are decimals (8.5 = 08:30). */
export type DayBlock = { kind: 'sleep' | 'home' | 'commute' | 'work' | 'outdoor'; start: number; end: number; band: Band }
export type MockMember = { id: string; nickname: string; avatar: string; commuteMode: HouseholdDraft['members'][number]['commuteMode']; shares: { commute: number; outdoor: number; indoor: number }; day: DayBlock[] }

export const mockMembers: MockMember[] = [
  { id: '0b6f5a52-4c1e-4c3a-9f0e-1a2b3c4d5e01', nickname: 'Riya', avatar: '👩', commuteMode: 'auto', shares: { commute: 0.42, outdoor: 0.05, indoor: 0.53 },
    day: [{ kind: 'sleep', start: 0, end: 7, band: 'poor' }, { kind: 'home', start: 7, end: 8.5, band: 'poor' }, { kind: 'commute', start: 8.5, end: 9.25, band: 'severe' }, { kind: 'work', start: 9.25, end: 18, band: 'moderate' }, { kind: 'commute', start: 18, end: 18.75, band: 'severe' }, { kind: 'home', start: 18.75, end: 24, band: 'poor' }] },
  { id: '0b6f5a52-4c1e-4c3a-9f0e-1a2b3c4d5e02', nickname: 'Aarav', avatar: '🧒', commuteMode: 'none', shares: { commute: 0, outdoor: 0.34, indoor: 0.66 },
    day: [{ kind: 'sleep', start: 0, end: 7, band: 'poor' }, { kind: 'home', start: 7, end: 8, band: 'poor' }, { kind: 'work', start: 8, end: 14, band: 'moderate' }, { kind: 'home', start: 14, end: 17, band: 'poor' }, { kind: 'outdoor', start: 17, end: 18, band: 'very_poor' }, { kind: 'home', start: 18, end: 24, band: 'poor' }] },
  { id: '0b6f5a52-4c1e-4c3a-9f0e-1a2b3c4d5e03', nickname: 'Dadi', avatar: '👵', commuteMode: 'none', shares: { commute: 0, outdoor: 0.29, indoor: 0.71 },
    day: [{ kind: 'sleep', start: 0, end: 6.5, band: 'moderate' }, { kind: 'outdoor', start: 6.5, end: 7.2, band: 'very_poor' }, { kind: 'home', start: 7.2, end: 24, band: 'poor' }] },
  { id: '0b6f5a52-4c1e-4c3a-9f0e-1a2b3c4d5e04', nickname: 'Kabir', avatar: '🏏', commuteMode: 'none', shares: { commute: 0, outdoor: 0.38, indoor: 0.62 },
    day: [{ kind: 'sleep', start: 0, end: 7, band: 'poor' }, { kind: 'home', start: 7, end: 8, band: 'poor' }, { kind: 'work', start: 8, end: 15, band: 'moderate' }, { kind: 'home', start: 15, end: 16, band: 'poor' }, { kind: 'outdoor', start: 16, end: 17.5, band: 'very_poor' }, { kind: 'home', start: 17.5, end: 24, band: 'poor' }] },
]
export const memberById = (id: string) => mockMembers.find(member => member.id === id)
const [riya, aarav, dadi, kabir] = mockMembers.map(member => member.id)

// Hourly PM2.5 (µg/m³) that fits a 24-h AQI of 312: dirty nights and mornings, a cleaner mid-afternoon.
const hourly = [215, 222, 228, 224, 210, 196, 188, 199, 207, 192, 170, 148, 126, 108, 96, 99, 112, 134, 162, 189, 206, 218, 226, 220]
/** Start hour of the lowest two-hour window in the forecast. */
export const cleanestStart = hourly.slice(0, -1).reduce((best, _, hour) => hourly[hour] + hourly[hour + 1] < hourly[best] + hourly[best + 1] ? hour : best, 0)
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`
const aqi = 312

export const airResponse: AirResponse = {
  location: { lat: 28.65, lon: 77.32, label: 'Anand Vihar, Delhi' },
  now: { aqi, band: aqiBand(aqi), dominant: 'PM2.5', pm25: 137, source: { kind: 'cpcb_station', name: 'Anand Vihar', distanceKm: 1.2, observedAt: '3:00 pm', stale: false } },
  outlook: hourly.map((pm25, hour) => ({ time: hh(hour), pm25, band: pm25Band(pm25) })),
  cleanWindows: [{ start: hh(cleanestStart), end: hh(cleanestStart + 2), meanPm25: (hourly[cleanestStart] + hourly[cleanestStart + 1]) / 2, leastBad: true }],
  weather: { tempC: 24, humidityPct: 60, windKmh: 8, windDirDeg: 315, precipMm: 0, code: 2, isDay: true, observedAt: '3:00 pm' }, updatedAt: '3:05 pm',
}

const impact = (deltaCig: number, deltaPct: number, co2: 'lower' | 'higher' | null = null, exposureQuantified = true): Impact => ({ deltaCig, deltaPct, deltaUg: Math.round(deltaCig * 800), exposureQuantified, co2Mode: co2 ? 'qualitative' : 'none', deltaCo2g: null, co2Direction: co2 })
const item = (actionId: string, kind: PlanItem['kind'], text: string, why: string, value: Impact, when?: PlanItem['when']): PlanItem => ({ actionId, kind, text, why, impact: value, when })

/** Per-room indoor estimates for the Home page. */
export const mockRooms = [
  { name: 'Bedroom', kind: 'bedroom' as const, indoorPm25: 84, band: pm25Band(84), minutesToSafe: 20 as number | null, bestVentilation: '2–4 pm', explanation: 'With the door shut and the purifier on, the bedroom gets to a safe level in about 20 minutes.', tip: impact(-0.3, -8) },
  { name: 'Living room', kind: 'living' as const, indoorPm25: 132, band: pm25Band(132), minutesToSafe: null, bestVentilation: '2–4 pm', explanation: 'Morning windows let in the dirtiest air of the day. Open them only between 2 and 4 pm.', tip: impact(-0.4, -11) },
]


const budgets: Record<string, { cigToday: number; ugToday: number; twa: number }> = { [riya]: { cigToday: 2.9, ugToday: 2340, twa: 131 }, [aarav]: { cigToday: 1.4, ugToday: 1150, twa: 118 }, [dadi]: { cigToday: 2.1, ugToday: 1600, twa: 142 }, [kabir]: { cigToday: 1.9, ugToday: 1720, twa: 126 } }
/** The What-If baseline for a member: the same numbers the Budget page starts from. */
export const baseFor = (memberId: string): Base => { const member = memberById(memberId); if (!member) throw new Error(`no mock member ${memberId}`); return { cig: budgets[memberId].cigToday, ug: budgets[memberId].ugToday, mode: member.commuteMode, shares: member.shares, rooms: mockRooms.map(room => room.name) } }
/** Impact of one plan action, computed by the same simulate() the What-If uses, so chips and What-If agree. */
const sim = (memberId: string, actionId: string) => { const base = baseFor(memberId); return simulate(base, presetFor(actionId, startChoices(base))).impact }

export const planResponse: PlanResponse = {
  planId: 'mock-plan', generatedBy: 'rules', model: null, generatedAt: '9:40 am', fallbackReason: null, aiAvailable: true, cached: false,
  air: { band: aqiBand(aqi), aqi }, headline: 'Very poor air today. Move outdoor time to 2–4 pm and keep the mornings indoors.',
  members: [
    { memberId: riya, summary: 'Your auto ride is most of today’s dose; the metro cuts it the most.', budget: budgets[riya], slots: [
      { slot: 'morning', items: [
        item('commute_metro', 'do', 'Take the metro instead of the auto', 'Your 45-minute auto ride is the dirtiest part of your day; closed metro coaches keep most of it out.', sim(riya, 'commute_metro'), { start: '08:30', end: '09:15' }),
        item('commute_n95', 'do', 'Wear an N95 on the commute', 'A well-fitted N95 filters most fine particles on the road.', sim(riya, 'commute_n95'), { start: '08:30', end: '09:15' })] },
      { slot: 'evening', items: [item('evening_errand', 'avoid', 'Skip the 7 pm market walk', 'Evening air is climbing back to the day’s worst by 7 pm.', impact(-0.2, -7), { start: '19:00', end: '19:30' })] }] },
    { memberId: aarav, summary: 'Play at 2–4 pm today, not 5 pm.', budget: budgets[aarav], slots: [
      { slot: 'afternoon', items: [item('outdoor_to_window', 'do', 'Play outside 2–4 pm instead of 5 pm', 'Air at 3 pm is about half as dirty as at 5 pm, and children breathe faster when they run.', sim(aarav, 'outdoor_to_window'), { start: '14:00', end: '16:00' })] },
      { slot: 'evening', items: [item('no_play_after_6', 'avoid', 'Avoid outdoor play after 6 pm', 'Pollution builds up again after sunset.', impact(-0.2, -14), { start: '18:00', end: '20:00' })] }] },
    { memberId: dadi, summary: 'Move your walk to the afternoon and run the purifier at night.', budget: budgets[dadi], slots: [
      { slot: 'morning', items: [item('windows_closed_peaks', 'avoid', 'Don’t open the windows before 11 am', 'Early morning air is among today’s dirtiest, and asthma makes you more sensitive to it.', sim(dadi, 'windows_closed_peaks'), { start: '06:00', end: '11:00' })] },
      { slot: 'afternoon', items: [item('walk_to_window', 'do', 'Move your 6:30 am walk to 2:30 pm', 'The cleanest air of the day is between 2 and 4 pm, and asthma makes the morning air harder on you.', sim(dadi, 'walk_to_window'), { start: '14:30', end: '15:10' })] },
      { slot: 'evening', items: [item('purifier_bedroom_night', 'do', 'Run the bedroom purifier from 9 pm', 'You spend the most hours in the bedroom; a purifier clears it in about 20 minutes.', sim(dadi, 'purifier_bedroom_night'), { start: '21:00', end: '07:00' })] }] },
    { memberId: kabir, summary: 'Start cricket at 2 pm and keep it under an hour.', budget: budgets[kabir], slots: [
      { slot: 'afternoon', items: [
        item('sports_to_window', 'do', 'Start cricket at 2 pm, not 4 pm', 'Hard breathing during sport pulls in more air, so the cleaner hours matter more for you.', sim(kabir, 'sports_to_window'), { start: '14:00', end: '15:30' }),
        item('shorter_practice', 'do', 'Keep practice under an hour', 'Each extra hour outside today adds about a quarter of a cigarette.', impact(-0.3, -16))] }] },
  ],
  household: [
    { actionId: 'windows_closed_peaks', text: 'Keep windows closed 6–11 am and after 7 pm', why: 'Outside air is dirtier than inside at those hours.', impact: sim(riya, 'windows_closed_peaks') },
    { actionId: 'no_incense', text: 'Skip incense and mosquito coils this week', why: 'Both add fine smoke indoors when the outside air is already very poor.', impact: impact(0, 0, null, false) },
  ],
}

export type { PlanItem }
