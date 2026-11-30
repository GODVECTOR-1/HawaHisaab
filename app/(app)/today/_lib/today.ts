import { memberOf, type Household } from '@/lib/app-data'
import { roomState } from '@/lib/core/indoor'
import type { AirResponse, PlanResponse, RoomDraft } from '@/lib/core/schemas'
import { hourIst } from '@/lib/core/time'
import { topMoves } from '@/lib/ui-format'

// Today's derived data, all from lib/core and the plan (no Gemini): who gets which move, the hour strip, the indoor card.

/** A home without room data: one closed, unfiltered 12 m² room (the onboarding "Skip" default). */
const DEFAULT_ROOM: RoomDraft = {
  name: '',
  kind: 'bedroom',
  areaM2: 12,
  heightM: 2.8,
  purifierCadr: null,
  windowHabit: 'mostly_closed',
}

/** The indoor card: the first bedroom, else the first room, else the default home. */
export function indoorCard(household: Household, today: number[], now = new Date()) {
  const room = household.rooms.find(r => r.kind === 'bedroom') ?? household.rooms[0]
  return { room: room ?? null, ...roomState(room ?? DEFAULT_ROOM, today, hourIst(now)) }
}

/** Each plan member still in the household, with their top move (each move shown to one person only). */
export function planMembers(plan: PlanResponse | null, household: Household | null) {
  if (!plan || !household) return []
  const moves = topMoves(plan)
  return plan.members.flatMap(m => {
    const person = memberOf(household, m.memberId)
    return person ? [{ ...m, person, best: moves.get(m.memberId) }] : []
  })
}
export type PlanMemberRow = ReturnType<typeof planMembers>[number]

/** The next 24 hours as HH:mm points, and the clean windows as index spans over them (for HourStrip). */
export function hourStrip(air: AirResponse | null) {
  const points = (air?.outlook ?? []).slice(0, 24).map(p => ({ ...p, time: p.time.slice(11, 16) }))
  const windows = (air?.cleanWindows ?? []).flatMap(w => {
    const start = points.findIndex(p => p.time === w.start)
    if (start < 0) return []
    const hours = Math.max(1, Number(w.end.slice(0, 2)) - Number(w.start.slice(0, 2)))
    return [{ start, end: start + hours, leastBad: w.leastBad }]
  })
  return { points, windows }
}
