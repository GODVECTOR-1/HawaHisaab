'use client'

import { useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { api } from './api'
import { AirResponse, type HouseholdDraft, type MemberDraft, type PlanResponse, type RoomDraft } from './core/schemas'
import { HOUSEHOLD_SELECT, HouseholdRow, bySort, toMember, toRoom } from './household-row'
import { useLanguage } from './i18n'
import { supabase } from './supabase/client'

// The app's data, loaded once for all (app) pages: the session's household (Supabase, RLS), then air and the plan
// in parallel (the hero renders as soon as air arrives). Air refreshes on focus and every 15 min.

export type Member = MemberDraft & { id: string }
export type Room = RoomDraft & { id: string }
export type Household = Pick<
  HouseholdDraft,
  'lat' | 'lon' | 'placeLabel' | 'lang' | 'cookingFuel' | 'indoorSources'
> & {
  id: string
  members: Member[]
  rooms: Room[]
}

interface Loaded<T> {
  key: string
  value?: T
  error?: unknown
}
export interface AppData {
  /** null until loaded; a missing session or household redirects to Welcome. */
  household: Household | null
  householdError: unknown
  air: AirResponse | null
  airError: unknown
  plan: PlanResponse | null
  planError: unknown
  /** True while the plan for the current language (or a Retry) is being written. */
  planPending: boolean
  retryPlan: () => void
  /** Reloads the household after an edit (Apply to my routine); air and the plan follow its new inputs. */
  reloadHousehold: () => void
}

const AIR_REFRESH_MS = 15 * 60_000
/** The last air response on this device (place + air only, no household data): Today paints it at once while it
 * refreshes (stale-while-revalidate), with its own "Updated" time. Delete my data removes it. */
export const AIR_CACHE = 'hh-last-air'
const AIR_CACHE_MAX_MS = 6 * 3_600_000
const noSubscribe = () => () => {}
function cachedAir(raw: string | null): AirResponse | null {
  const parsed = raw ? AirResponse.safeParse(JSON.parse(raw)) : null
  return parsed?.success && Date.now() - Date.parse(parsed.data.updatedAt) < AIR_CACHE_MAX_MS ? parsed.data : null
}
const AppDataContext = createContext<AppData | null>(null)

function toHousehold(row: HouseholdRow): Household {
  return {
    id: row.id,
    lat: row.lat,
    lon: row.lon,
    placeLabel: row.place_label ?? '',
    lang: row.lang,
    cookingFuel: row.cooking_fuel,
    indoorSources: row.indoor_sources,
    members: bySort(row.members).map(m => ({ id: m.id, ...toMember(m) })),
    rooms: bySort(row.rooms).map(r => ({ id: r.id, ...toRoom(r) })),
  }
}

/** Loads the session's household once for all (app) pages, then air and the plan in parallel (see the file header). */
export function AppDataProvider({ children }: { children: ReactNode }) {
  const router = useRouter()
  const { lang, setLang } = useLanguage()
  const [household, setHousehold] = useState<Household | null>(null)
  const [householdError, setHouseholdError] = useState<unknown>(null)
  const [air, setAir] = useState<Loaded<AirResponse> | null>(null)
  const [plan, setPlan] = useState<Loaded<PlanResponse> | null>(null)
  const [airTick, setAirTick] = useState(0)
  const [retries, setRetries] = useState(0)
  const [loads, setLoads] = useState(0)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const db = supabase()
        const { data: session } = await db.auth.getSession()
        if (!session.session) return router.replace('/')
        const { data, error } = await db.from('households').select(HOUSEHOLD_SELECT).maybeSingle()
        if (error) throw error
        if (!live) return
        if (!data) return router.replace('/')
        const loaded = toHousehold(HouseholdRow.parse(data))
        setLang(loaded.lang) // the household's language wins; batched with the next line, so the plan is asked once
        setHousehold(loaded)
      } catch (err) {
        if (live) setHouseholdError(err)
      }
    })()
    return () => {
      live = false
    }
  }, [router, setLang, loads])

  // The language toggle saves back to the household.
  useEffect(() => {
    if (!household || household.lang === lang) return
    void supabase()
      .from('households')
      .update({ lang })
      .eq('id', household.id)
      .then(() => setHousehold(h => h && { ...h, lang }))
  }, [household, lang])

  const where = household && `${household.lat},${household.lon}`
  useEffect(() => {
    if (!household || !where) return
    const key = `${where}:${airTick}`
    api.air(household.lat, household.lon).then(
      value => {
        setAir({ key, value })
        localStorage.setItem(AIR_CACHE, JSON.stringify(value))
      },
      error => setAir(prev => ({ key, value: prev?.value, error })), // keep the last good air on a failed refresh
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch on place or tick, not on every household edit
  }, [where, airTick])
  useEffect(() => {
    const refresh = () => setAirTick(n => n + 1)
    const timer = setInterval(refresh, AIR_REFRESH_MS)
    addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      removeEventListener('focus', refresh)
    }
  }, [])

  const householdId = household?.id
  // A reload (an edited routine) changes the plan's input, so it asks again.
  const planKey = householdId ? `${householdId}:${lang}:${retries}:${loads}` : null
  useEffect(() => {
    if (!householdId || !planKey) return
    let live = true
    api.plan({ householdId, lang, ...(retries ? { force: true } : {}) }).then(
      value => live && setPlan({ key: planKey, value }),
      error => live && setPlan(prev => ({ key: planKey, value: prev?.value, error })),
    )
    return () => {
      live = false
    }
  }, [householdId, lang, retries, planKey, loads])

  // Read once on the client (null while server-rendering, so hydration matches).
  const cacheRaw = useSyncExternalStore(
    noSubscribe,
    () => localStorage.getItem(AIR_CACHE),
    () => null,
  )
  const cached = useMemo(() => cachedAir(cacheRaw), [cacheRaw])

  const retryPlan = useCallback(() => setRetries(n => n + 1), [])
  const reloadHousehold = useCallback(() => setLoads(n => n + 1), [])
  const value = useMemo<AppData>(
    () => ({
      household,
      householdError,
      air: air?.value ?? cached,
      airError: air?.error ?? null,
      plan: plan?.value ?? null,
      planError: plan && plan.key === planKey ? (plan.error ?? null) : null,
      planPending: planKey !== null && plan?.key !== planKey,
      retryPlan,
      reloadHousehold,
    }),
    [household, householdError, air, cached, plan, planKey, retryPlan, reloadHousehold],
  )
  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>
}

/** The app's data from AppDataProvider; throws outside it. */
export function useAppData(): AppData {
  const value = useContext(AppDataContext)
  if (!value) throw new Error('useAppData must be used inside AppDataProvider')
  return value
}

/** The member's row by id, from the loaded household. */
export const memberOf = (household: Household | null, id: string): Member | undefined =>
  household?.members.find(m => m.id === id)
