import { FORECAST, WINDOW_OPEN_HOURS } from './constants'
import { buildDay, computeDay, okLimit, type DayResult, type Totals } from './dose'
import { NO_CO2, carpoolCo2, modeSwitchCo2, type Co2Fields } from './emissions'
import { cleanWindows, hourRanges, worstHours } from './forecast'
import { bestVentilationHour, roomHourly, type RoomInput, type RoomOptions } from './indoor'
import type { ActivityKind, CommuteMode, HouseholdDraft, Impact, MemberDraft, RoomKind } from './schemas'
import { fromMinutes, hourClock, toMinutes } from './time'

export type ActionId =
  | 'commute_metro'
  | 'commute_ac_bus'
  | 'commute_ac_car'
  | 'commute_shift_earlier'
  | 'commute_shift_later'
  | 'outdoor_to_window'
  | 'outdoor_to_indoor'
  | 'mask_n95_commute'
  | 'purifier_bedroom_night'
  | 'windows_closed_peak'
  | 'ventilate_in_window'
  | 'carpool'
  | 'combine_trips'
  | 'wet_mop'
  | 'no_incense'
  | 'kitchen_exhaust'
  | 'no_mosquito_coil'
export type ActionArea = 'routine' | 'indoor' | 'sustainable'
export type ActionRoom = RoomInput & { id: string; name: string; kind: RoomKind }
export interface ActionContext {
  hourlyOutdoorPm25: readonly number[]
  /** IST hour from which windows still count (default 6). */ fromHour?: number
}
/** A What-If state: the member's routine plus the switches no profile field holds. */
export interface Scenario {
  member: MemberDraft
  maskCommute: boolean
  roomOptions: Readonly<Record<string, RoomOptions>>
}
export interface CandidateAction {
  id: ActionId
  area: ActionArea
  label: string
  impact: Impact
  when?: { start: string; end: string }
}

interface Env {
  rooms: readonly ActionRoom[]
  outdoor: readonly number[]
  from: number
  bedroom?: ActionRoom
  living?: ActionRoom
  memberRooms: ActionRoom[]
}
interface Applied {
  scenario: Scenario
  label: string
  when?: { start: string; end: string }
}
interface ActionDef {
  id: ActionId
  area: ActionArea
  quantified: boolean
  apply(s: Scenario, env: Env): Applied | null
  co2?(base: Scenario, next: Scenario): Co2Fields
}

/** Only actions saving more than this many cigarettes enter the catalog (SCIENCE §6). */
const MIN_SAVING_CIG = 0.05
/** Purifier-at-night hours (IST): the window purifier_bedroom_night and the What-If both use. */
export const NIGHT = [21, 22, 23, 0, 1, 2, 3, 4, 5, 6]
const MODE: Record<CommuteMode, string> = {
  none: 'none',
  walk: 'walk',
  cycle: 'cycle',
  auto: 'auto',
  two_wheeler: 'two-wheeler',
  bus: 'bus',
  car_open: 'car (windows open)',
  car_ac: 'car (AC)',
  metro: 'metro',
}
const OUTING: Record<ActivityKind, string> = {
  none: 'outing',
  walk: 'walk',
  play: 'outdoor play',
  sports: 'sports',
  yoga_outdoor: 'outdoor yoga',
}
const UNQUANTIFIED: Omit<Impact, keyof Co2Fields> = {
  deltaCig: null,
  deltaPct: null,
  deltaUg: null,
  exposureQuantified: false,
}
const LOWER_CO2: Co2Fields = { co2Mode: 'qualitative', deltaCo2g: null, co2Direction: 'lower' }

type Commuter = MemberDraft & { commuteStart: string; commuteMinutes: number }
type Outer = MemberDraft & { activity: Exclude<ActivityKind, 'none'>; activityStart: string; activityMinutes: number }
/** True when the member has a commute with a start time and duration. */
export const commuting = (m: MemberDraft): m is Commuter =>
  m.commuteMode !== 'none' && m.commuteStart !== null && !!m.commuteMinutes
/** True when the member has an outdoor activity with a start time and duration. */
export const outing = (m: MemberDraft): m is Outer =>
  m.activity !== 'none' && m.activityStart !== null && !!m.activityMinutes
const span = (start: string, minutes: number) => ({ start, end: fromMinutes(toMinutes(start) + minutes) })
const withMember = (s: Scenario, patch: Partial<MemberDraft>): Scenario => ({ ...s, member: { ...s.member, ...patch } })
const withRoom = (s: Scenario, id: string, patch: RoomOptions): Scenario => ({
  ...s,
  roomOptions: { ...s.roomOptions, [id]: { ...s.roomOptions[id], ...patch } },
})
const openHours = (s: Scenario, room: ActionRoom) =>
  s.roomOptions[room.id]?.windowOpenHours ?? WINDOW_OPEN_HOURS[room.windowHabit]

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []

function envOf(member: MemberDraft, rooms: readonly ActionRoom[], context: ActionContext): Env {
  // ponytail: a bedroom named after the member ("Dadi's room") is theirs, else the first bedroom; add members.room_id if that's not enough.
  const own = rooms.find(r => r.kind === 'bedroom' && words(r.name).includes(member.nickname.toLowerCase()))
  const bedroom = own ?? rooms.find(r => r.kind === 'bedroom') ?? rooms[0]
  const living = rooms.find(r => r.kind === 'living') ?? bedroom
  const memberRooms = [...new Set([bedroom, living].filter((r): r is ActionRoom => r !== undefined))]
  return {
    rooms,
    outdoor: context.hourlyOutdoorPm25,
    from: Math.max(FORECAST.value.windowFrom, context.fromHour ?? 0),
    bedroom,
    living,
    memberRooms,
  }
}

/** The member's day under a scenario: buildDay + roomHourly per room + computeDay (SCIENCE §2, §4). */
function run(s: Scenario, env: Env): DayResult {
  const blocks = buildDay(s.member, {
    bedroomId: env.bedroom?.id,
    homeRoomId: env.living?.id,
    maskCommute: s.maskCommute,
  })
  const series = Object.fromEntries(env.rooms.map(r => [r.id, roomHourly(r, env.outdoor, s.roomOptions[r.id])]))
  return computeDay(blocks, env.outdoor, series, s.member.ageGroup)
}

const switchTo = (id: ActionId, to: CommuteMode, name: string): ActionDef => ({
  id,
  area: 'routine',
  quantified: true,
  apply: s =>
    commuting(s.member) && s.member.commuteMode !== to
      ? {
          scenario: withMember(s, { commuteMode: to }),
          label: `Take ${name} instead of the ${MODE[s.member.commuteMode]} for the ${s.member.commuteStart} commute`,
          when: span(s.member.commuteStart, s.member.commuteMinutes),
        }
      : null,
  co2: (base, next) => modeSwitchCo2(base.member, next.member.commuteMode),
})

const shift = (id: ActionId, sign: 1 | -1): ActionDef => ({
  id,
  area: 'routine',
  quantified: true,
  apply: (s, env) => {
    if (!commuting(s.member)) return null
    const { commuteStart, commuteMinutes } = s.member
    const tries = [30, 60].map(d => withMember(s, { commuteStart: fromMinutes(toMinutes(commuteStart) + sign * d) }))
    const [best] = tries.map(t => ({ t, cig: run(t, env).cigarettes })).sort((a, b) => a.cig - b.cig)
    const start = best?.t.member.commuteStart
    return best && start
      ? { scenario: best.t, label: `Leave at ${start} instead of ${commuteStart}`, when: span(start, commuteMinutes) }
      : null
  },
})

const ACTIONS: readonly ActionDef[] = [
  switchTo('commute_metro', 'metro', 'the metro'),
  switchTo('commute_ac_bus', 'bus', 'an AC bus'),
  switchTo('commute_ac_car', 'car_ac', 'a car with AC on recirculation'),
  shift('commute_shift_earlier', -1),
  shift('commute_shift_later', 1),
  {
    id: 'outdoor_to_window',
    area: 'routine',
    quantified: true,
    apply: (s, env) => {
      const m = s.member
      const [best] = outing(m) ? cleanWindows(env.outdoor, okLimit(m), env.from) : []
      if (!outing(m) || !best) return null
      const start = toMinutes(m.activityStart)
      if (start >= toMinutes(best.start) && start < toMinutes(best.end)) return null
      return {
        scenario: withMember(s, { activityStart: best.start }),
        label: `Move the ${m.activityStart} ${OUTING[m.activity]} to ${best.start}-${best.end}`,
        when: span(best.start, m.activityMinutes),
      }
    },
  },
  {
    id: 'outdoor_to_indoor',
    area: 'routine',
    quantified: true,
    apply: s =>
      outing(s.member)
        ? {
            scenario: withMember(s, { activity: 'none' }),
            label: `Do the ${s.member.activityStart} ${OUTING[s.member.activity]} indoors today`,
            when: span(s.member.activityStart, s.member.activityMinutes),
          }
        : null,
  },
  {
    id: 'mask_n95_commute',
    area: 'routine',
    quantified: true,
    apply: s =>
      commuting(s.member) && !s.maskCommute
        ? {
            scenario: { ...s, maskCommute: true },
            label: 'Wear a well-fitted N95 on the commute',
            when: span(s.member.commuteStart, s.member.commuteMinutes),
          }
        : null,
  },
  {
    id: 'purifier_bedroom_night',
    area: 'indoor',
    quantified: true,
    apply: (s, env) =>
      env.bedroom?.purifierCadr
        ? {
            scenario: withRoom(s, env.bedroom.id, { purifierOnHours: NIGHT }),
            label: `Run the purifier in ${env.bedroom.name} 21:00-07:00`,
            when: { start: '21:00', end: '07:00' },
          }
        : null,
  },
  {
    id: 'windows_closed_peak',
    area: 'indoor',
    quantified: true,
    apply: (s, env) => {
      const worst = worstHours(env.outdoor, 4)
      const rooms = env.memberRooms.filter(r => openHours(s, r).some(h => worst.includes(h)))
      if (!rooms.length) return null
      const scenario = rooms.reduce(
        (acc, r) => withRoom(acc, r.id, { windowOpenHours: openHours(s, r).filter(h => !worst.includes(h)) }),
        s,
      )
      return { scenario, label: `Keep windows shut ${hourRanges(worst).join(', ')}` }
    },
  },
  {
    id: 'ventilate_in_window',
    area: 'indoor',
    quantified: true,
    apply: (s, env) => {
      const hour = bestVentilationHour(env.outdoor, env.from)
      if (hour === null || !env.memberRooms.length) return null
      const scenario = env.memberRooms.reduce(
        (acc, r) => withRoom(acc, r.id, { windowOpenHours: [], ventilateHour: hour }),
        s,
      )
      return {
        scenario,
        label: `Air the home for 30 minutes at ${hourClock(hour)} and keep windows shut otherwise`,
        when: span(hourClock(hour), 30),
      }
    },
  },
  {
    id: 'carpool',
    area: 'sustainable',
    quantified: false,
    apply: s =>
      commuting(s.member) && s.member.commuteMode.startsWith('car')
        ? {
            scenario: s,
            label: 'Share the car commute with a colleague',
            when: span(s.member.commuteStart, s.member.commuteMinutes),
          }
        : null,
    co2: base => carpoolCo2(base.member),
  },
  {
    id: 'combine_trips',
    area: 'sustainable',
    quantified: false,
    apply: s =>
      ['car_open', 'car_ac', 'two_wheeler'].includes(s.member.commuteMode)
        ? { scenario: s, label: 'Combine errands into one trip' }
        : null,
    co2: () => LOWER_CO2,
  },
]

/** A member's routine with no What-If switches on. */
export const baseScenario = (member: MemberDraft): Scenario => ({ member, maskCommute: false, roomOptions: {} })

/** Runs a scenario for the What-If (browser) and simulate_choice (server). */
export const evaluate = (s: Scenario, rooms: readonly ActionRoom[], context: ActionContext): DayResult =>
  run(s, envOf(s.member, rooms, context))

/** Applies one action to a scenario (actions compose); unchanged when the action doesn't apply to this member. */
export function applyAction(s: Scenario, id: ActionId, rooms: readonly ActionRoom[], context: ActionContext): Scenario {
  return ACTIONS.find(a => a.id === id)?.apply(s, envOf(s.member, rooms, context))?.scenario ?? s
}

/**
 * Impact of going from `base` to `next` (negative = better): Δcig to 1 decimal, Δ% integer, Δµg to the nearest 10
 * (SCIENCE §8), plus the CO₂ fields.
 */
export function impactBetween(base: Totals, next: Totals, co2: Co2Fields = NO_CO2): Impact {
  const d = next.cigarettes - base.cigarettes
  return {
    deltaCig: Math.round(d * 10) / 10 + 0,
    deltaPct: base.cigarettes > 0 ? Math.round((d / base.cigarettes) * 100) + 0 : 0,
    deltaUg: Math.round((next.inhaledUg - base.inhaledUg) / 10) * 10 + 0,
    exposureQuantified: true,
    ...co2,
  }
}

/**
 * The actions Gemini may recommend for one member (SCIENCE §6), best first: impact = computeDay(with action) −
 * computeDay(base). Exposure actions enter only when they save more than 0.05 cigarettes; CO₂-only actions
 * (carpool, combine_trips) enter when relevant, as qualitative unless their factor is verified.
 */
export function candidateActions(
  member: MemberDraft,
  rooms: readonly ActionRoom[],
  context: ActionContext,
): CandidateAction[] {
  const env = envOf(member, rooms, context)
  const base = baseScenario(member)
  const baseDay = run(base, env)
  const found: { action: CandidateAction; saving: number }[] = []
  for (const def of ACTIONS) {
    const applied = def.apply(base, env)
    if (!applied) continue
    const co2 = def.co2?.(base, applied.scenario) ?? NO_CO2
    const day = def.quantified ? run(applied.scenario, env) : null
    const saving = day ? day.cigarettes - baseDay.cigarettes : 0
    if (day && saving >= -MIN_SAVING_CIG) continue
    const impact = day ? impactBetween(baseDay, day, co2) : { ...UNQUANTIFIED, ...co2 }
    found.push({
      action: {
        id: def.id,
        area: def.area,
        label: applied.label,
        impact,
        ...(applied.when ? { when: applied.when } : {}),
      },
      saving,
    })
  }
  return found.sort((a, b) => a.saving - b.saving).map(f => f.action)
}

/** Household-level indoor actions, not quantified (SCIENCE §4 indoor sources, §6). */
export function householdActions(household: Pick<HouseholdDraft, 'indoorSources' | 'cookingFuel'>): CandidateAction[] {
  const tip = (id: ActionId, label: string): CandidateAction => ({
    id,
    area: 'indoor',
    label,
    impact: { ...UNQUANTIFIED, ...NO_CO2 },
  })
  return [
    tip('wet_mop', 'Wet-mop floors instead of sweeping'),
    ...(household.indoorSources.includes('incense') ? [tip('no_incense', 'Skip incense this week')] : []),
    ...(household.indoorSources.includes('mosquito_coil')
      ? [tip('no_mosquito_coil', 'Use a net or a plug-in instead of a mosquito coil')]
      : []),
    ...(['biomass', 'kerosene'].includes(household.cookingFuel)
      ? [tip('kitchen_exhaust', 'Run the kitchen exhaust while cooking')]
      : []),
  ]
}
