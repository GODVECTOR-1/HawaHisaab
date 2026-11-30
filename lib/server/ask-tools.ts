import 'server-only'
import { Type, type FunctionDeclaration } from '@google/genai'
import { z } from 'zod'
import { candidateActions, type ActionId, type ActionRoom } from '../core/actions'
import type { AskTool, SourceInfo } from '../core/schemas'
import { clockIst, formatClock, hourIst } from '../core/time'
import { bySort, toMember } from '../household-row'
import type { AskInput } from './ask'

// The four Ask tools (docs/AI.md §3): declarations for Gemini and their implementations, which read only the session
// household and its air. Tool outputs come from our code, never from the model.

export type Tool = z.output<typeof AskTool>

const ACTION_IDS = [
  'commute_metro',
  'commute_ac_bus',
  'commute_ac_car',
  'commute_shift_earlier',
  'commute_shift_later',
  'outdoor_to_window',
  'outdoor_to_indoor',
  'mask_n95_commute',
  'purifier_bedroom_night',
  'windows_closed_peak',
  'ventilate_in_window',
  'carpool',
  'combine_trips',
  'wet_mop',
  'no_incense',
  'kitchen_exhaust',
  'no_mosquito_coil',
] as const satisfies readonly ActionId[]

export const TOOLS: FunctionDeclaration[] = [
  {
    name: 'get_air_now',
    description: "The household's current 24-hour AQI, band, PM2.5, its source (name, observed time) and the weather.",
  },
  {
    name: 'get_outlook',
    description: 'Hourly PM2.5 forecast (adjusted, with bands, times in IST) and the cleanest windows today.',
    parameters: {
      type: Type.OBJECT,
      properties: { hours: { type: Type.INTEGER, description: 'Hours ahead, 1-48 (default 24)' } },
    },
  },
  {
    name: 'get_household',
    description: 'The family members (key, nickname, age group, conditions, routine) and rooms. This household only.',
  },
  {
    name: 'simulate_choice',
    description:
      "Today's computed effect of one action for one member: cigarettes, percent, inhaled PM2.5, CO2. Use it for 'what if' questions.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        member: { type: Type.STRING, description: 'The member key, e.g. m1' },
        actionId: { type: Type.STRING, enum: [...ACTION_IDS] },
      },
      required: ['member', 'actionId'],
    },
  },
]

/** The four tools: each reads only the session household and its air; a member key from the model is checked first. */
export function tools(input: AskInput, sources: SourceInfo[]) {
  const members = bySort(input.row.members).map((m, i) => ({ key: `m${i + 1}`, member: toMember(m) }))
  const rooms: ActionRoom[] = bySort(input.row.rooms).map((r, i) => ({
    id: `r${i + 1}`,
    name: r.name,
    kind: r.kind,
    areaM2: r.area_m2,
    heightM: r.height_m,
    purifierCadr: r.purifier_cadr,
    windowHabit: r.window_habit,
  }))
  const cite = (s: SourceInfo) => {
    if (!sources.some(x => x.name === s.name && x.observedAt === s.observedAt)) sources.push(s)
  }
  return {
    async get_air_now() {
      const { air } = await input.air()
      cite(air.now.source)
      // observedTime: the IST clock label to quote (the raw ISO stamp reads badly in an answer).
      return {
        now: air.now,
        observedTime: formatClock(clockIst(new Date(air.now.source.observedAt)), input.lang),
        weather: air.weather,
      }
    },
    async get_outlook(args: Record<string, unknown>) {
      const hours = z.coerce
        .number()
        .int()
        .min(1)
        .max(48)
        .catch(24)
        .parse(args.hours ?? 24)
      const { air } = await input.air()
      cite(air.now.source)
      return { outlook: air.outlook.slice(0, hours), cleanWindows: air.cleanWindows, source: air.now.source.name }
    },
    async get_household() {
      return {
        members: members.map(({ key, member: m }) => ({
          key,
          nickname: m.nickname,
          ageGroup: m.ageGroup,
          conditions: m.conditions,
          commute: m.commuteMode,
          commuteStart: m.commuteStart,
          activity: m.activity,
          activityStart: m.activityStart,
          daytime: m.daytimeIndoors,
        })),
        rooms: rooms.map(r => ({
          key: r.id,
          name: r.name,
          kind: r.kind,
          hasPurifier: Boolean(r.purifierCadr),
          windowHabit: r.windowHabit,
        })),
      }
    },
    async simulate_choice(args: Record<string, unknown>) {
      const who = members.find(m => m.key === args.member)
      if (!who)
        return { error: `There is no member "${String(args.member)}" in this household. Use a key from get_household.` }
      const { day } = await input.air()
      if (!day) return { error: 'No PM2.5 data for this place right now.' }
      const found = candidateActions(who.member, rooms, { hourlyOutdoorPm25: day, fromHour: hourIst(input.now) }).find(
        a => a.id === args.actionId,
      )
      return found
        ? { applicable: true, label: found.label, impact: found.impact, ...(found.when ? { when: found.when } : {}) }
        : { applicable: false, note: 'This action does not apply to this member today, or saves too little to count.' }
    },
  }
}
