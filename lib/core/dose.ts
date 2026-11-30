import {
  BREATHING_RATE,
  CIGARETTE_PM25,
  DEFAULT_DAY,
  EXPOSURE_FACTORS,
  INDOOR,
  N95_FACTOR,
  OK_LIMIT,
  SENSITIVITY,
  type Activity,
  type Place,
} from './constants'
import type { ActivityKind, AgeGroup, CommuteMode, MemberDraft } from './schemas'
import { fromMinutes, toMinutes } from './time'

/** One stretch of a member's day in IST. `end` may be before `start` (crosses midnight) or '24:00'. */
export interface Block {
  start: string
  end: string
  place: Place
  activity: Activity
  /** Home blocks: the room whose indoor series applies. */
  roomId?: string
  /** Extra multiplier on the block's concentration, e.g. an N95 on the commute. */
  filter?: number
}
export interface DayOptions {
  bedroomId?: string
  homeRoomId?: string
  maskCommute?: boolean
}
/** Indoor PM2.5 per hour (24 values) for each room id, from indoor.ts roomHourly. */
export type RoomSeries = Readonly<Record<string, readonly number[]>>
export interface Totals {
  twa: number
  cigarettes: number
  inhaledUg: number
}
export interface BlockResult {
  block: Block
  meanPm25: number
  hours: number
  cigarettes: number
  inhaledUg: number
}
export interface DayResult extends Totals {
  perBlock: BlockResult[]
  /** Totals for the part of the day before `nowHour` (fractional, e.g. 14.5): cigarettes and µg accrued, TWA so far. */
  soFar(nowHour: number): Totals
}

const MIN_PER_DAY = 1440
const HOURS = 24
type Cell = Omit<Block, 'start' | 'end'>

const COMMUTE: Readonly<Record<Exclude<CommuteMode, 'none'>, Cell>> = {
  walk: { place: 'roadside', activity: 'moderate' },
  cycle: { place: 'roadside', activity: 'moderate' },
  auto: { place: 'auto', activity: 'light' },
  two_wheeler: { place: 'two_wheeler', activity: 'light' },
  bus: { place: 'bus', activity: 'light' },
  car_open: { place: 'car_open', activity: 'light' },
  car_ac: { place: 'car_ac', activity: 'light' },
  metro: { place: 'metro', activity: 'light' },
}
const OUTING: Readonly<Record<Exclude<ActivityKind, 'none'>, Cell>> = {
  walk: { place: 'outdoor', activity: 'moderate' },
  play: { place: 'outdoor', activity: 'moderate' },
  sports: { place: 'outdoor', activity: 'vigorous' },
  yoga_outdoor: { place: 'outdoor', activity: 'light' },
}
const homeCell = (activity: Activity, roomId: string | undefined): Cell =>
  roomId === undefined ? { place: 'home', activity } : { place: 'home', activity, roomId }

/**
 * A member's 24-h day as blocks (SCIENCE §2): sleep 22:00–06:00 in the bedroom, home otherwise, then office or
 * school, the commute out and back, and the outdoor activity, each painted over the last (wrapping past midnight).
 */
export function buildDay(member: MemberDraft, opts: DayOptions = {}): Block[] {
  const home = homeCell('sedentary', opts.homeRoomId)
  const cells = new Array<Cell>(MIN_PER_DAY).fill(home)
  const paint = (start: number, minutes: number, cell: Cell) => {
    for (let m = start; m < start + minutes; m++) cells[m % MIN_PER_DAY] = cell
  }
  paint(toMinutes(DEFAULT_DAY.sleep.start), DEFAULT_DAY.sleep.minutes, homeCell('sleep', opts.bedroomId))

  const away = member.daytimeIndoors === 'home' ? null : DEFAULT_DAY[member.daytimeIndoors]
  const awayCell: Cell = { place: 'office', activity: 'sedentary' }
  if (member.commuteMode !== 'none' && member.commuteStart && member.commuteMinutes) {
    const out = toMinutes(member.commuteStart)
    const trip = member.commuteMinutes
    // Home-based commuters (errands) are back after the same default stay; only office/school paints the stay.
    const stay = (away ?? DEFAULT_DAY.office).minutes
    const ride: Cell = opts.maskCommute
      ? { ...COMMUTE[member.commuteMode], filter: N95_FACTOR.value }
      : COMMUTE[member.commuteMode]
    if (away) paint(out + trip, stay, awayCell)
    paint(out, trip, ride)
    paint(out + trip + stay, trip, ride)
  } else if (away) {
    paint(toMinutes(away.start), away.minutes, awayCell)
  }
  if (member.activity !== 'none' && member.activityStart && member.activityMinutes) {
    paint(toMinutes(member.activityStart), member.activityMinutes, OUTING[member.activity])
  }

  const blocks: Block[] = []
  for (let start = 0, m = 1; m <= MIN_PER_DAY; m++) {
    const cell = cells[start]
    if (cell && (m === MIN_PER_DAY || cells[m] !== cell)) {
      blocks.push({ start: fromMinutes(start), end: fromMinutes(m, true), ...cell })
      start = m
    }
  }
  return blocks
}

/** Steady state of the room model with windows closed and no purifier, P·a / (a + k): home without room data. */
const HOME_FALLBACK =
  (INDOOR.penetration.value * INDOOR.achClosed.value) / (INDOOR.achClosed.value + INDOOR.deposition.value)

function concentration(block: Block, hour: number, outdoor: readonly number[], rooms: RoomSeries): number {
  const out = outdoor[hour] ?? 0
  const room = block.place === 'home' && block.roomId !== undefined ? rooms[block.roomId]?.[hour] : undefined
  const base = block.place === 'home' ? (room ?? HOME_FALLBACK * out) : EXPOSURE_FACTORS[block.place].value * out
  return base * (block.filter ?? 1)
}

/** Minutes of the day a block covers, as 0–1439 (a block whose end is before its start wraps past midnight). */
function minutesOf(block: Block): number[] {
  const start = toMinutes(block.start)
  let end = toMinutes(block.end)
  if (end < start) end += MIN_PER_DAY
  return Array.from({ length: end - start }, (_, i) => (start + i) % MIN_PER_DAY)
}

/**
 * Breath Budget for one day (SCIENCE §2). Block concentration C = factor × C_out(h) (home: the room's indoor series,
 * N95: × filter); TWA = Σ C·t / 24 h; cigarettes = TWA / 22 (Berkeley Earth); inhaled µg = Σ C · VE(age, activity) · t
 * (EPA Exposure Factors Handbook 2011, Table 6-2). Blocks should cover the day once, as buildDay's do.
 */
export function computeDay(
  blocks: readonly Block[],
  hourlyOutdoorPm25: readonly number[],
  rooms: RoomSeries,
  ageGroup: AgeGroup,
): DayResult {
  if (hourlyOutdoorPm25.length !== HOURS) throw new RangeError(`hourlyOutdoorPm25 needs ${HOURS} values`)
  const rates = BREATHING_RATE.value[ageGroup]
  const conc = new Array<number>(MIN_PER_DAY).fill(NaN)
  const dose = new Array<number>(MIN_PER_DAY).fill(0)
  const perBlock = blocks.map((block): BlockResult => {
    let sum = 0
    let ug = 0
    const minutes = minutesOf(block)
    for (const m of minutes) {
      const c = concentration(block, Math.floor(m / 60), hourlyOutdoorPm25, rooms)
      const d = (c * rates[block.activity]) / 60
      conc[m] = c
      dose[m] = d
      sum += c
      ug += d
    }
    const n = minutes.length
    return {
      block,
      meanPm25: n ? sum / n : 0,
      hours: n / 60,
      cigarettes: sum / MIN_PER_DAY / CIGARETTE_PM25.value,
      inhaledUg: ug,
    }
  })
  const totalsUntil = (until: number): Totals => {
    let sum = 0
    let ug = 0
    let n = 0
    for (let m = 0; m < until; m++) {
      const c = conc[m] ?? NaN
      if (Number.isNaN(c)) continue
      sum += c
      ug += dose[m] ?? 0
      n++
    }
    return { twa: n ? sum / n : 0, cigarettes: sum / MIN_PER_DAY / CIGARETTE_PM25.value, inhaledUg: ug }
  }
  const soFar = (nowHour: number) => totalsUntil(Math.min(MIN_PER_DAY, Math.max(0, Math.round(nowHour * 60))))
  return { ...totalsUntil(MIN_PER_DAY), perBlock, soFar }
}

/** Display rounding (SCIENCE §8): cigarettes to 1 decimal (never −0). */
export const roundCig = (x: number) => Math.round(x * 10) / 10 + 0
/** Display rounding (SCIENCE §8): inhaled µg to the nearest 10 (never −0). */
export const roundUg = (x: number) => Math.round(x / 10) * 10 + 0
/** A day's totals as the API's budget: cigarettes to 1 decimal, µg to the nearest 10, TWA to an integer. */
export const toBudget = (t: Totals) => ({
  cigToday: roundCig(t.cigarettes),
  ugToday: roundUg(t.inhaledUg),
  twa: Math.round(t.twa) + 0,
})

/** Sensitivity s = base(age) + Σ conditions (asthma/COPD +0.5, heart +0.5, pregnancy +0.4), capped at 2.5 (SCIENCE §5, heuristic). */
export function sensitivity(member: Pick<MemberDraft, 'ageGroup' | 'conditions'>): number {
  const { base, conditions, cap } = SENSITIVITY.value
  const extra = [...new Set(member.conditions)].reduce((sum, c) => sum + conditions[c], 0)
  return Math.min(cap, base[member.ageGroup] + extra)
}

/** Hourly PM2.5 that is "fine to be outdoors" for this member: max(15, 60 / s) µg/m³ (SCIENCE §5). */
export const okLimit = (member: Pick<MemberDraft, 'ageGroup' | 'conditions'>): number =>
  Math.max(OK_LIMIT.value.floor, OK_LIMIT.value.base / sensitivity(member))
