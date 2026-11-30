import 'server-only'
import { createHash } from 'node:crypto'
import { candidateActions, householdActions, type ActionRoom, type CandidateAction } from '../core/actions'
import { hourRanges, worstHours } from '../core/forecast'
import { roomState, type RoomState } from '../core/indoor'
import type { Band, Lang, MemberDraft, RoomCoachResponse } from '../core/schemas'
import { hourClock } from '../core/time'
import { bySort, type HouseholdRow } from '../household-row'
import { actionText } from './plan-rules'
import type { AiRooms, RoomCoachInput } from './room-ai'

// Household rooms → lib/core room states and candidate tips, the id-free Gemini input (keys r1… in sort order), the
// en/hi rules fallback and the response (docs/API.md POST /api/room-coach, SCIENCE §4, §6).

export interface CoachRoom {
  key: string
  id: string
  room: ActionRoom
  state: RoomState
  candidates: CandidateAction[]
}
export interface RoomContext {
  input: RoomCoachInput
  hash: string
  rooms: CoachRoom[]
  household: CandidateAction[]
  /** The day's worst hours, 'HH:00-HH:00' ranges (Hindi templates name them). */
  worst: string
}

/**
 * Who a room's tips are scored for: an adult at home all day in that room (envOf then uses it as both bedroom and
 * living room). ponytail: per-member scoring when rooms get owners (members.room_id).
 */
const RESIDENT: MemberDraft = {
  nickname: 'resident',
  avatar: '',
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
}

/** Room states and tips for `day` (24 hourly outdoor PM2.5 values); only `roomId` when given. */
export function buildRoomContext(
  row: HouseholdRow,
  day: number[],
  band: Band,
  lang: Lang,
  nowHour: number,
  roomId?: string,
): RoomContext {
  const context = { hourlyOutdoorPm25: day, fromHour: nowHour }
  const rooms = bySort(row.rooms)
    .map((r, i): CoachRoom => {
      const room: ActionRoom = {
        id: `r${i + 1}`,
        name: r.name,
        kind: r.kind,
        areaM2: r.area_m2,
        heightM: r.height_m,
        purifierCadr: r.purifier_cadr,
        windowHabit: r.window_habit,
      }
      const candidates = candidateActions(RESIDENT, [room], context).filter(a => a.area === 'indoor')
      return { key: room.id, id: r.id, room, state: roomState(room, day, nowHour), candidates }
    })
    .filter(r => !roomId || r.id === roomId)
  const household = householdActions({ indoorSources: row.indoor_sources, cookingFuel: row.cooking_fuel })
  const brief = (a: CandidateAction) => ({ id: a.id, label: a.label })
  const input: RoomCoachInput = {
    lang,
    air: { band },
    sources: { cookingFuel: row.cooking_fuel, indoorSources: row.indoor_sources },
    rooms: rooms.map(({ key, room, state, candidates }) => ({
      key,
      name: room.name,
      kind: room.kind,
      indoorPm25Now: Math.round(state.indoorPm25Now),
      band: state.band,
      minutesToSafe: state.minutesToSafe,
      ventilateNow: state.ventilateNow,
      bestVentilationHour: state.bestVentilationHour === null ? null : hourClock(state.bestVentilationHour),
      hasPurifier: Boolean(room.purifierCadr),
      windowHabit: room.windowHabit,
      candidateActions: candidates.map(brief),
    })),
    householdActions: household.map(brief),
  }
  const worst = hourRanges(worstHours(day, 4)).join(', ')
  return { input, hash: createHash('sha256').update(JSON.stringify(input)).digest('hex'), rooms, household, worst }
}

const VENTILATE: Record<Lang, (yes: boolean) => string> = {
  en: yes => (yes ? 'Outside air is cleaner than inside right now.' : 'Outside air is dirtier than inside right now.'),
  hi: yes => (yes ? 'बाहर की हवा अभी अंदर से ज़्यादा साफ़ है।' : 'बाहर की हवा अभी अंदर से ज़्यादा प्रदूषित है।'),
}

/** The template explanation (rules fallback): names the room, says how soon it is safe and what to do with the windows. */
function explain({ room, state }: CoachRoom, lang: Lang): string {
  const name = room.name
  const purifier = Boolean(room.purifierCadr)
  const best = state.bestVentilationHour === null ? null : hourClock(state.bestVentilationHour)
  const m = state.minutesToSafe
  if (lang === 'en') {
    const shut = `With the windows shut${purifier ? ' and the purifier on' : ''}`
    const reach =
      m === 0
        ? `${name} is at a safe level now.`
        : m === null
          ? `${shut}, ${name} won't reach a safe level today.`
          : `${shut}, ${name} reaches a safe level in about ${m} minutes.`
    const air = state.ventilateNow
      ? 'Outside air is cleaner right now, so open the windows for a while.'
      : best
        ? `Keep the windows shut now; ${best} is the best time to air it.`
        : 'Keep the windows shut today.'
    return `${reach} ${air}`
  }
  const shut = `खिड़कियाँ बंद रखें${purifier ? ' और प्यूरीफ़ायर चलाएँ' : ''}`
  const reach =
    m === 0
      ? `${name} में हवा अभी सुरक्षित स्तर पर है।`
      : m === null
        ? `खिड़कियाँ बंद रखने${purifier ? ' और प्यूरीफ़ायर चलाने' : ''} पर भी ${name} आज सुरक्षित स्तर तक नहीं पहुँचेगा।`
        : `${shut} तो ${name} लगभग ${m} मिनट में सुरक्षित स्तर पर आ जाएगा।`
  const air = state.ventilateNow
    ? 'बाहर की हवा अभी ज़्यादा साफ़ है, थोड़ी देर खिड़कियाँ खोलें।'
    : best
      ? `अभी खिड़कियाँ बंद रखें; हवा देने का सबसे अच्छा समय ${best} बजे है।`
      : 'आज खिड़कियाँ बंद रखें।'
  return `${reach} ${air}`
}

/**
 * The rules answer in the Gemini shape: per room its best tips (lib/core order), topped up with household tips, each
 * household tip in one room only so the cards don't repeat.
 */
export function rulesRooms(ctx: RoomContext, lang: Lang): AiRooms {
  const left = [...ctx.household]
  return {
    rooms: ctx.rooms.map(r => {
      const own = r.candidates.slice(0, 3)
      const tips = [...own, ...left.splice(0, 3 - own.length)]
      return {
        key: r.key,
        explanation: explain(r, lang),
        tips: tips.map(a => ({ actionId: a.id, text: actionText(a, lang, ctx.worst) })),
      }
    }),
  }
}

/** Keys → this household's room ids, with every number and impact from lib/core (never from Gemini). */
export function toRoomsResponse(ai: AiRooms, ctx: RoomContext, lang: Lang): RoomCoachResponse['rooms'] {
  return ctx.rooms.map(r => {
    const out = ai.rooms.find(x => x.key === r.key)
    const find = (id: string) => r.candidates.find(a => a.id === id) ?? ctx.household.find(a => a.id === id)
    return {
      roomId: r.id,
      name: r.room.name,
      kind: r.room.kind,
      indoorPm25Now: Math.round(r.state.indoorPm25Now),
      band: r.state.band,
      minutesToSafe: r.state.minutesToSafe,
      ventilateNow: r.state.ventilateNow,
      ventilateReason: VENTILATE[lang](r.state.ventilateNow),
      bestVentilationHour: r.state.bestVentilationHour === null ? null : hourClock(r.state.bestVentilationHour),
      explanation: out?.explanation ?? explain(r, lang),
      tips: (out?.tips ?? []).flatMap(t => {
        const a = find(t.actionId)
        return a ? [{ actionId: t.actionId, text: t.text, impact: a.impact }] : []
      }),
    }
  })
}
