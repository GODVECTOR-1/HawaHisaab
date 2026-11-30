import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { HOUSEHOLD_SELECT, HouseholdRow } from '../household-row'
import { RouteError } from './route'

/**
 * The session's household with its members and rooms, for the AI routes (plan, room-coach, ask). RLS hides another
 * sign-in's household, so that reads as NOT_FOUND as well.
 */
export async function loadHousehold(supabase: SupabaseClient, householdId: string): Promise<HouseholdRow> {
  const { data, error } = await supabase.from('households').select(HOUSEHOLD_SELECT).eq('id', householdId).maybeSingle()
  if (error) throw new RouteError('DB_UNAVAILABLE', 'Could not load the household.', { retryAfter: 5 })
  if (!data) throw new RouteError('NOT_FOUND', 'Household not found.')
  return HouseholdRow.parse(data)
}
