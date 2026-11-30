import 'server-only'
import { createServerClient, type CookieMethodsServer } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'
import { env } from '../env'

/**
 * Server Supabase client acting as the caller: their cookie session, so RLS (owner_id = auth.uid()) applies.
 * Create one per request. Null when Supabase isn't configured. There is no service-role key anywhere (TRD §5).
 */
export function createSupabase(cookies: CookieMethodsServer): SupabaseClient | null {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key } = env
  return url && key ? createServerClient(url, key, { cookies }) : null
}

/** One cheap query without a session (RLS returns no rows): true when Postgres answered within 3 s. Also the daily keep-alive. */
export async function pingDb(): Promise<boolean> {
  const db = createSupabase({ getAll: () => [], setAll: () => {} })
  if (!db) return false
  try {
    const { error } = await db
      .from('households')
      .select('id', { head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(3000))
    return !error
  } catch {
    return false
  }
}
