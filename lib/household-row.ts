import { z } from 'zod'
import {
  ActivityKind,
  AgeGroup,
  CommuteMode,
  Condition,
  CookingFuel,
  IndoorSource,
  Lang,
  RoomKind,
  WindowHabit,
  type MemberDraft,
  type RoomDraft,
} from './core/schemas'

// The household as Supabase returns it (snake_case rows, Postgres types), shared by /api/plan (server) and the
// browser, which both read it under RLS with one nested select.

export const HOUSEHOLD_SELECT =
  'id, lat, lon, place_label, lang, cooking_fuel, indoor_sources, ' +
  'members(id, nickname, avatar, age_group, conditions, commute_mode, commute_start, commute_minutes, commute_km, activity, activity_start, activity_minutes, daytime_indoors, sort), ' +
  'rooms(id, name, kind, area_m2, height_m, purifier_cadr, window_habit, sort)'

const num = z.coerce.number() // numeric columns
const time = z
  .string()
  .nullable()
  .transform(t => (t ? t.slice(0, 5) : null)) // Postgres time 'HH:MM:SS' → 'HH:mm'
const MemberRow = z.object({
  id: z.string(),
  nickname: z.string(),
  avatar: z.string().nullable(),
  age_group: AgeGroup,
  conditions: z.array(Condition),
  commute_mode: CommuteMode,
  commute_start: time,
  commute_minutes: num.nullable(),
  commute_km: num.nullable(),
  activity: ActivityKind,
  activity_start: time,
  activity_minutes: num.nullable(),
  daytime_indoors: z.enum(['home', 'office', 'school']),
  sort: num,
})
const RoomRow = z.object({
  id: z.string(),
  name: z.string(),
  kind: RoomKind,
  area_m2: num,
  height_m: num,
  purifier_cadr: num.nullable(),
  window_habit: WindowHabit,
  sort: num,
})
export const HouseholdRow = z.object({
  id: z.string(),
  lat: num,
  lon: num,
  place_label: z.string().nullable().default(null),
  lang: Lang.default('en'),
  cooking_fuel: CookingFuel,
  indoor_sources: z.array(IndoorSource),
  members: z.array(MemberRow).min(1),
  rooms: z.array(RoomRow),
})
export type HouseholdRow = z.output<typeof HouseholdRow>
export type MemberRow = z.output<typeof MemberRow>
export type RoomRow = z.output<typeof RoomRow>

export const bySort = <T extends { sort: number }>(rows: T[]) => [...rows].sort((a, b) => a.sort - b.sort)

/** A members row → MemberDraft (camelCase, 'HH:mm' times, numeric columns as numbers). */
export const toMember = (m: MemberRow): MemberDraft => ({
  nickname: m.nickname,
  avatar: m.avatar ?? '',
  ageGroup: m.age_group,
  conditions: m.conditions,
  commuteMode: m.commute_mode,
  commuteStart: m.commute_start,
  commuteMinutes: m.commute_minutes,
  commuteKm: m.commute_km,
  activity: m.activity,
  activityStart: m.activity_start,
  activityMinutes: m.activity_minutes,
  daytimeIndoors: m.daytime_indoors,
})
/** A rooms row → RoomDraft. */
export const toRoom = (r: RoomRow): RoomDraft => ({
  name: r.name,
  kind: r.kind,
  areaM2: r.area_m2,
  heightM: r.height_m,
  purifierCadr: r.purifier_cadr,
  windowHabit: r.window_habit,
})

/** A member draft → its members row (snake_case), for the browser's edits under RLS. */
export const memberRow = (m: MemberDraft, sort: number) => ({
  nickname: m.nickname,
  avatar: m.avatar,
  age_group: m.ageGroup,
  conditions: m.conditions,
  commute_mode: m.commuteMode,
  commute_start: m.commuteStart,
  commute_minutes: m.commuteMinutes,
  commute_km: m.commuteKm,
  activity: m.activity,
  activity_start: m.activityStart,
  activity_minutes: m.activityMinutes,
  daytime_indoors: m.daytimeIndoors,
  sort,
})
/** A room draft → its rooms row. */
export const roomRow = (r: RoomDraft, sort: number) => ({
  name: r.name,
  kind: r.kind,
  area_m2: r.areaM2,
  height_m: r.heightM,
  purifier_cadr: r.purifierCadr,
  window_habit: r.windowHabit,
  sort,
})
