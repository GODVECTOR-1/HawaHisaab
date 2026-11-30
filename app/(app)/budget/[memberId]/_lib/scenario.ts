import { type Member, type Room } from '@/lib/app-data'
import { applyAction, baseScenario, commuting, NIGHT, type ActionContext, type Scenario } from '@/lib/core/actions'
import { fromMinutes } from '@/lib/core/time'
import { HABITS_PREFIX } from '@/lib/household-edit'
import { type BlockResult } from '@/lib/core/dose'
import type { CommuteMode } from '@/lib/core/schemas'

// What-If scenario building for the Budget panel: choices -> lib/core scenario, timeline kinds,
// and the habits only this browser remembers.

export type Choices = {
  mode: CommuteMode
  moveOutdoor: boolean
  n95: boolean
  purifiers: Record<string, boolean>
  windowsClosed: boolean
}
export type Kind = 'sleep' | 'home' | 'commute' | 'work' | 'outdoor'
export { NIGHT, commuting as commutes, outing as goesOut } from '@/lib/core/actions'
/** Hour of day (fractional) as HH:mm. */
export const clock = (hour: number) => fromMinutes(hour * 60)
export const kindOf = (b: BlockResult): Kind =>
  b.block.activity === 'sleep'
    ? 'sleep'
    : b.block.place === 'home'
      ? 'home'
      : b.block.place === 'office'
        ? 'work'
        : b.block.place === 'outdoor'
          ? 'outdoor'
          : 'commute'

/** "Try it" from the Family plan presets the switch the action maps to. */
export function preset(id: string | null, c: Choices, rooms: Room[]): Choices {
  const modes: Record<string, CommuteMode> = { commute_metro: 'metro', commute_ac_bus: 'bus', commute_ac_car: 'car_ac' }
  const mode = id ? modes[id] : undefined
  if (mode) return { ...c, mode }
  if (id === 'mask_n95_commute') return { ...c, n95: true }
  if (id === 'outdoor_to_window') return { ...c, moveOutdoor: true }
  if (id === 'windows_closed_peak') return { ...c, windowsClosed: true }
  const bedroom = rooms.find(r => r.kind === 'bedroom' && r.purifierCadr)
  if (id === 'purifier_bedroom_night' && bedroom) return { ...c, purifiers: { ...c.purifiers, [bedroom.id]: true } }
  return c
}

/** The member's day with the switches applied: lib/core actions compose on one scenario. */
export function scenarioOf(member: Member, c: Choices, rooms: Room[], context: ActionContext): Scenario {
  let s: Scenario = {
    ...baseScenario({ ...member, commuteMode: commuting(member) ? c.mode : member.commuteMode }),
    maskCommute: c.n95,
  }
  if (c.moveOutdoor) s = applyAction(s, 'outdoor_to_window', rooms, context)
  if (c.windowsClosed) s = applyAction(s, 'windows_closed_peak', rooms, context)
  const roomOptions = { ...s.roomOptions }
  for (const r of rooms)
    if (r.purifierCadr && c.purifiers[r.id]) roomOptions[r.id] = { ...roomOptions[r.id], purifierOnHours: NIGHT }
  return { ...s, roomOptions }
}

/** The switches no member column holds (N95, purifiers at night, windows shut at the peak): this browser remembers them. */
export type Habits = Pick<Choices, 'n95' | 'purifiers' | 'windowsClosed'>
export const habitsKey = (id: string) => `${HABITS_PREFIX}${id}`
export function savedHabits(id: string): Partial<Habits> {
  try {
    return JSON.parse(localStorage.getItem(habitsKey(id)) ?? '{}') as Partial<Habits>
  } catch {
    return {}
  }
}

/** Remembers this member's browser-only switches after "Apply to my routine". */
export function saveHabits(id: string, c: Choices) {
  localStorage.setItem(
    habitsKey(id),
    JSON.stringify({ n95: c.n95, purifiers: c.purifiers, windowsClosed: c.windowsClosed }),
  )
}
