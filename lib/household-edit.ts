'use client'
import type { HouseholdDraft, MemberDraft, RoomDraft } from './core/schemas'
import { memberRow, roomRow } from './household-row'
import { supabase } from './supabase/client'

// Browser edits of the saved household (API.md "Database calls from the browser"): update / insert / delete under
// RLS, never through a route.

type Keyed<T> = T & { id?: string }
export type EditDraft = Omit<HouseholdDraft, 'members' | 'rooms'> & {
  members: Keyed<MemberDraft>[]
  rooms: Keyed<RoomDraft>[]
}

async function check(p: PromiseLike<{ error: unknown }>): Promise<void> {
  const { error } = await p
  if (error) throw error
}

/** Update rows with an id, insert the new ones, then delete the rows no longer listed. */
async function sync<T>(
  householdId: string,
  table: 'members' | 'rooms',
  items: Keyed<T>[],
  toRow: (item: T, sort: number) => Record<string, unknown>,
) {
  const db = supabase()
  const { data, error } = await db.from(table).select('id').eq('household_id', householdId)
  if (error) throw error
  const keep = new Set<string>()
  for (const [sort, item] of items.entries()) {
    if (item.id) {
      keep.add(item.id)
      await check(db.from(table).update(toRow(item, sort)).eq('id', item.id))
    } else await check(db.from(table).insert({ ...toRow(item, sort), household_id: householdId }))
  }
  const gone = (data ?? []).map(r => String(r.id)).filter(id => !keep.has(id))
  if (gone.length) await check(db.from(table).delete().in('id', gone))
}

/**
 * Saves an edited household: the household row, then members and rooms (update the ones with an id, insert new ones,
 * then delete the removed ones). Deletes run last, so a failure part-way never leaves the household empty.
 * ponytail: not one transaction; an update_household RPC if partial saves ever show up.
 */
/** localStorage prefix for the What-If switches only this browser remembers (N95, purifiers, windows). */
export const HABITS_PREFIX = 'hh-habits-'

export async function saveHousehold(householdId: string, draft: EditDraft): Promise<void> {
  const db = supabase()
  await check(
    db
      .from('households')
      .update({
        lat: draft.lat,
        lon: draft.lon,
        place_label: draft.placeLabel,
        cooking_fuel: draft.cookingFuel,
        indoor_sources: draft.indoorSources,
      })
      .eq('id', householdId),
  )
  await sync(householdId, 'members', draft.members, memberRow)
  await sync(householdId, 'rooms', draft.rooms, roomRow)
}

/** "Delete my data": the household and everything under it (FK cascade); already gone counts as done. Then sign out. */
export async function deleteHousehold(householdId: string): Promise<void> {
  const db = supabase()
  await check(db.from('households').delete().eq('id', householdId))
  // This device's traces too: the cached air and the What-If habits (theme and language stay).
  for (const key of Object.keys(localStorage))
    if (key === 'hh-last-air' || key.startsWith(HABITS_PREFIX)) localStorage.removeItem(key)
  await db.auth.signOut()
}
