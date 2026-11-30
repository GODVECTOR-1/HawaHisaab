import type { Lang, Slot } from './schemas'

// Every date and clock in the app is Asia/Kolkata (IST, +05:30, no DST). Functions run in UTC on Vercel,
// so nothing here reads the machine's local time zone, and `now` is always passed in.

const IST = 'Asia/Kolkata'
const MIN_PER_DAY = 1440
const istFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function istParts(now: Date): Record<'year' | 'month' | 'day' | 'hour' | 'minute', string> {
  const parts = Object.fromEntries(istFormat.formatToParts(now).map(p => [p.type, p.value]))
  return {
    year: parts.year ?? '',
    month: parts.month ?? '',
    day: parts.day ?? '',
    hour: parts.hour ?? '',
    minute: parts.minute ?? '',
  }
}

/** IST calendar date of `now` as 'YYYY-MM-DD' (the plans.for_date key). */
export function todayIst(now: Date): string {
  const p = istParts(now)
  return `${p.year}-${p.month}-${p.day}`
}

/** IST hour of `now`, 0–23 (the index into a day's hourly arrays). */
export const hourIst = (now: Date): number => Number(istParts(now).hour)

/** IST wall-clock time of `now` as 'HH:mm'. */
export function clockIst(now: Date): string {
  const p = istParts(now)
  return `${p.hour}:${p.minute}`
}

/** Plan slot of an hour: morning before 12:00, afternoon before 17:00, evening after. */
export const slotOfHour = (hour: number): Slot => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening')

/** Plan slot that `now` falls in, in IST. */
export const slotOf = (now: Date): Slot => slotOfHour(hourIst(now))

/** 'HH:mm' (00:00–24:00) → minutes since midnight. */
export function toMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(hhmm)
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : NaN
  if (!(minutes <= MIN_PER_DAY)) throw new RangeError(`not a clock time: ${hhmm}`)
  return minutes
}

/** Minutes since midnight → 'HH:mm', wrapping past midnight; exactly one day is '24:00' when `endOfDay` is set. */
export function fromMinutes(minutes: number, endOfDay = false): string {
  if (endOfDay && minutes === MIN_PER_DAY) return '24:00'
  const m = ((Math.round(minutes) % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** Hour index → 'HH:00'. */
export const hourClock = (hour: number): string => fromMinutes(hour * 60, true)

const CPCB_DMY = /^(\d{2})-(\d{2})-(\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/
const CPCB_YMD = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/

/**
 * Parses data.gov.in's `last_update` ("DD-MM-YYYY HH:mm:ss", IST without an offset; "YYYY-MM-DD HH:mm:ss" also
 * accepted) into ISO 8601 with +05:30. Returns null for anything else, including impossible dates like 31-02.
 */
export function parseCpcbLastUpdate(text: string): string | null {
  const trimmed = text.trim()
  const dmy = CPCB_DMY.exec(trimmed)
  const ymd = dmy ? null : CPCB_YMD.exec(trimmed)
  const [y, mo, d, h, mi, s] = dmy ? [dmy[3], dmy[2], dmy[1], dmy[4], dmy[5], dmy[6]] : ymd ? ymd.slice(1) : []
  if (!y || !mo || !d || !h || !mi) return null
  const iso = `${y}-${mo}-${d}T${h}:${mi}:${s ?? '00'}+05:30`
  const date = new Date(iso)
  // Round-trip check: Date rolls 31-02 over to March, so the IST date must come back unchanged.
  return !Number.isNaN(date.getTime()) && todayIst(date) === `${y}-${mo}-${d}` && clockIst(date) === `${h}:${mi}`
    ? iso
    : null
}

/** Hindi part of day for an hour: रात (night) / सुबह (morning) / दोपहर (afternoon) / शाम (evening). */
const hindiDayPart = (hour: number) =>
  hour < 4 ? 'रात' : hour < 12 ? 'सुबह' : hour < 16 ? 'दोपहर' : hour < 19 ? 'शाम' : 'रात'

/**
 * 'HH:mm' → a clock for people, always with ASCII digits: en '8:30 am' / '2:00 pm'; hi 'सुबह 8:30 बजे'.
 * '24:00' reads as midnight.
 */
export function formatClock(hhmm: string, lang: Lang): string {
  const minutes = toMinutes(hhmm) % MIN_PER_DAY
  const hour = Math.floor(minutes / 60)
  const clock = `${hour % 12 || 12}:${String(minutes % 60).padStart(2, '0')}`
  return lang === 'hi' ? `${hindiDayPart(hour)} ${clock} बजे` : `${clock} ${hour < 12 ? 'am' : 'pm'}`
}
