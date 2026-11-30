import { HouseholdDraft, type Lang } from '@/lib/core/schemas'
import { saveHousehold, type EditDraft } from '@/lib/household-edit'
import { HOUSEHOLD_SELECT, HouseholdRow, bySort, toMember, toRoom } from '@/lib/household-row'
import { supabase } from '@/lib/supabase/client'

// Onboarding's three trips to Supabase: create a household, load the saved one for editing, save the edit.

/** Only the members and rooms that were given a name are saved. */
export const named = (draft: EditDraft) => ({
  members: draft.members.filter(m => m.nickname.trim()),
  rooms: draft.rooms.filter(r => r.name.trim()),
})

/** Supabase's own sign-in limit answers 429 without a retryAfter. */
export const isRateLimited = (err: unknown) =>
  typeof err === 'object' && err !== null && 'status' in err && err.status === 429

/**
 * An anonymous sign-in (unless this browser has one) + one create_household call: one transaction that returns the
 * existing household on a retry or double click (API.md). Never client-side inserts.
 */
export async function createHousehold(draft: EditDraft, lang: Lang) {
  const parsed = HouseholdDraft.safeParse({ ...draft, lang, ...named(draft) })
  if (!parsed.success) throw new Error('invalid draft')
  const db = supabase()
  const { data } = await db.auth.getSession()
  if (!data.session) {
    const { error } = await db.auth.signInAnonymously()
    if (error) throw error
  }
  const { error } = await db.rpc('create_household', { payload: parsed.data })
  if (error) throw error
}

/** This browser's saved household as an editable draft (rows keep their ids), or null when there is none. */
export async function loadSavedHousehold(): Promise<{ id: string; draft: EditDraft } | null> {
  const { data } = await supabase().from('households').select(HOUSEHOLD_SELECT).maybeSingle()
  if (!data) return null
  const row = HouseholdRow.parse(data)
  return {
    id: row.id,
    draft: {
      name: 'My family',
      lat: row.lat,
      lon: row.lon,
      placeLabel: row.place_label ?? '',
      lang: row.lang,
      cookingFuel: row.cooking_fuel,
      indoorSources: row.indoor_sources,
      members: bySort(row.members).map(m => ({ id: m.id, ...toMember(m) })),
      rooms: bySort(row.rooms).map(r => ({ id: r.id, ...toRoom(r) })),
    },
  }
}

/** Edit mode: members and rooms are updated in place by id, so budget links stay valid. */
export async function updateHousehold(id: string, draft: EditDraft, lang: Lang) {
  const { members, rooms } = named(draft)
  const parsed = HouseholdDraft.safeParse({ ...draft, lang, members, rooms })
  if (!parsed.success) throw new Error('invalid draft')
  await saveHousehold(id, {
    ...parsed.data,
    members: parsed.data.members.map((m, i) => ({ ...m, id: members[i]?.id })),
    rooms: parsed.data.rooms.map((r, i) => ({ ...r, id: rooms[i]?.id })),
  })
}
