'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from 'lucide-react'
import { LangToggle, SurfaceSheet } from '@/components/hh'
import SoftAurora from '@/components/hh/SoftAurora'
import { ThemeToggle, useIsDark } from '@/components/hh/ThemeToggle'
import { useLanguage } from '@/lib/i18n'
import { api } from '@/lib/api'
import { HouseholdDraft, type Place } from '@/lib/core/schemas'
import { saveHousehold, type EditDraft } from '@/lib/household-edit'
import { HOUSEHOLD_SELECT, HouseholdRow, bySort, toMember, toRoom } from '@/lib/household-row'
import { supabase } from '@/lib/supabase/client'

import { blankMember, blankRoom, placeLabel, reducer } from './_lib/state'
import { FamilyStep } from './_components/FamilyStep'
import { HomeStep } from './_components/HomeStep'
import { LocationStep } from './_components/LocationStep'
const watchWidth = (onChange: () => void) => {
  addEventListener('resize', onChange)
  return () => removeEventListener('resize', onChange)
}

export default function OnboardingPage() {
  const { t, lang } = useLanguage()
  const dark = useIsDark()
  // On phones the sheet covers most of the aurora, so it glows brighter there.
  const phone = useSyncExternalStore(
    watchWidth,
    () => innerWidth < 640,
    () => false,
  )
  const router = useRouter()
  const params = useSearchParams()
  const searchRef = useRef<HTMLInputElement>(null)
  const sampleState = params.get('state')
  const requestedStep = params.get('step')
  // ?edit=location|family|home (Settings): one step of the saved household, saved with update/insert/delete.
  const editing = (['location', 'family', 'home'] as const).find(e => e === params.get('edit')) ?? null
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const initialStep = editing
    ? { location: 0, family: 1, home: 2 }[editing]
    : requestedStep
      ? Math.min(2, Math.max(0, Number(requestedStep) - 1))
      : 0
  const initialDraft: EditDraft = {
    name: 'My family',
    lat: 0,
    lon: 0,
    placeLabel: '',
    lang,
    cookingFuel: 'lpg_png',
    indoorSources: [],
    members: [blankMember()],
    rooms: [{ ...blankRoom(), name: t('onboarding.roomTypes.bedroom') }],
  }
  const [state, dispatch] = useReducer(reducer, {
    step: initialStep,
    draft: initialDraft,
    query: sampleState === 'search-empty' ? 'zz' : '',
    search: [],
    searching: false,
    busy: false,
    error: '',
    locationMessage: '',
    expanded: 0,
  })
  const members = state.draft.members
  const searchTimer = useRef<number | null>(null)
  const searchController = useRef<AbortController | null>(null)
  const updateQuery = (query: string) => {
    dispatch({ type: 'query', query })
    if (searchTimer.current !== null) window.clearTimeout(searchTimer.current)
    searchController.current?.abort()
    const normalized = query.trim().slice(0, 64)
    if (normalized.length < 2) {
      dispatch({ type: 'results', search: [] })
      return
    }
    dispatch({ type: 'searching' })
    searchTimer.current = window.setTimeout(() => {
      const controller = new AbortController()
      searchController.current = controller
      void api
        .places(normalized, controller.signal)
        .then(result => {
          if (searchController.current === controller) dispatch({ type: 'results', search: result.places })
        })
        .catch(() => {
          if (!controller.signal.aborted) dispatch({ type: 'results', search: [] })
        })
    }, 300)
  }
  useEffect(
    () => () => {
      if (searchTimer.current !== null) window.clearTimeout(searchTimer.current)
      searchController.current?.abort()
    },
    [],
  )
  useEffect(() => {
    if (sampleState === 'location-denied') {
      dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') })
      searchRef.current?.focus()
    }
    if (sampleState === 'outside-india') dispatch({ type: 'locationMessage', message: t('onboarding.outsideIndia') })
  }, [sampleState, t])
  useEffect(() => {
    if (!editing) return
    let live = true
    void (async () => {
      const { data } = await supabase().from('households').select(HOUSEHOLD_SELECT).maybeSingle()
      if (!live) return
      if (!data) return router.replace('/onboarding')
      const row = HouseholdRow.parse(data)
      setHouseholdId(row.id)
      dispatch({
        type: 'restore',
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
      })
    })()
    return () => {
      live = false
    }
  }, [editing, router])
  const selectPlace = (place: Place) => {
    dispatch({
      type: 'location',
      lat: Math.round(place.lat * 100) / 100,
      lon: Math.round(place.lon * 100) / 100,
      label: placeLabel(place),
    })
    updateQuery('')
  }
  const locate = () => {
    dispatch({ type: 'busy', busy: true })
    dispatch({ type: 'locationMessage', message: '' })
    if (!navigator.geolocation) {
      dispatch({ type: 'busy', busy: false })
      searchRef.current?.focus()
      dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') })
      return
    }
    navigator.geolocation.getCurrentPosition(
      position => {
        const lat = Math.round(position.coords.latitude * 100) / 100
        const lon = Math.round(position.coords.longitude * 100) / 100
        dispatch({ type: 'busy', busy: false })
        if (lat < 6 || lat > 38 || lon < 68 || lon > 98) {
          dispatch({ type: 'locationMessage', message: t('onboarding.outsideIndia') })
          return
        }
        dispatch({
          type: 'location',
          lat,
          lon,
          label: `${lat.toFixed(2)}, ${lon.toFixed(2)} · ${t('onboarding.countryIndia')}`,
        })
      },
      () => {
        dispatch({ type: 'busy', busy: false })
        dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') })
        searchRef.current?.focus()
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
    )
  }
  // Save = an anonymous sign-in (unless this browser has one) + one create_household call, one transaction that
  // returns the existing household on a retry or double click (API.md). Never client-side inserts.
  const save = async () => {
    dispatch({ type: 'busy', busy: true })
    dispatch({ type: 'error', error: '' })
    const draft = HouseholdDraft.safeParse({
      ...state.draft,
      lang,
      members: state.draft.members.filter(m => m.nickname.trim()),
      rooms: state.draft.rooms.filter(r => r.name.trim()),
    })
    try {
      if (!draft.success) throw new Error('invalid draft')
      const db = supabase()
      const { data } = await db.auth.getSession()
      if (!data.session) {
        const { error } = await db.auth.signInAnonymously()
        if (error) throw error
      }
      const { error } = await db.rpc('create_household', { payload: draft.data })
      if (error) throw error
      router.push('/today')
    } catch (err) {
      // Supabase's own sign-in limit answers 429 without a retryAfter.
      const limited = typeof err === 'object' && err !== null && 'status' in err && err.status === 429
      dispatch({ type: 'error', error: limited ? t('onboarding.rateLimited') : t('onboarding.saveError') })
      dispatch({ type: 'busy', busy: false })
    }
  }
  // Edit mode: rows keep their ids, so members and rooms are updated in place (budget links stay valid).
  const saveEdit = async () => {
    if (!householdId) return
    if (!state.draft.placeLabel) {
      dispatch({ type: 'locationMessage', message: t('onboarding.chooseLocation') })
      return
    }
    const members = state.draft.members.filter(m => m.nickname.trim())
    if (!members.length) {
      dispatch({ type: 'error', error: t('onboarding.addNamedMember') })
      return
    }
    const rooms = state.draft.rooms.filter(r => r.name.trim())
    const parsed = HouseholdDraft.safeParse({ ...state.draft, lang, members, rooms })
    dispatch({ type: 'busy', busy: true })
    dispatch({ type: 'error', error: '' })
    try {
      if (!parsed.success) throw new Error('invalid draft')
      await saveHousehold(householdId, {
        ...parsed.data,
        members: parsed.data.members.map((m, i) => ({ ...m, id: members[i]?.id })),
        rooms: parsed.data.rooms.map((r, i) => ({ ...r, id: rooms[i]?.id })),
      })
      router.push('/today')
    } catch {
      dispatch({ type: 'error', error: t('onboarding.saveError') })
      dispatch({ type: 'busy', busy: false })
    }
  }
  return (
    <main
      id="main"
      className="relative isolate min-h-[100dvh] bg-[#edf6f3] px-3 pb-4 pt-[max(1rem,env(safe-area-inset-top))] text-ink dark:bg-night dark:text-white sm:px-6 sm:pb-7 sm:pt-7"
    >
      {/* SoftAurora: drifts, bends toward the cursor and pulses on every click or tap. Ink-on-paper rendering in light mode. */}
      <SoftAurora className="fixed inset-0 -z-10" lightMode={!dark} brightness={phone ? 1.7 : 1} />
      <div className="mx-auto max-w-3xl">
        <header className="mb-4 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex min-h-11 items-center gap-2.5 text-lg font-extrabold">
            <Image src="/logo.svg" alt="" width={40} height={40} className="size-10 rounded-[29%] shadow-md" />
            HawaHisaab
          </Link>
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <LangToggle />
          </div>
        </header>
        <SurfaceSheet className="glass-clear rounded-[var(--radius-sheet)]">
          <div className="mx-auto max-w-2xl p-4 sm:p-8">
            {!editing && (
              <div className="flex items-center justify-between">
                <p className="text-sm font-extrabold">{t('onboarding.stepLabel', { step: state.step + 1 })}</p>
                <div
                  className="flex gap-2"
                  role="progressbar"
                  aria-label={t('onboarding.progress')}
                  aria-valuemin={1}
                  aria-valuemax={3}
                  aria-valuenow={state.step + 1}
                >
                  {[0, 1, 2].map(step => (
                    <span
                      key={step}
                      className={`size-2.5 rounded-full ${state.step >= step ? 'bg-clean-deep' : 'bg-ink/15'}`}
                    />
                  ))}
                </div>
              </div>
            )}
            {state.step === 0 && (
              <LocationStep
                state={state}
                searchRef={searchRef}
                sampleState={sampleState}
                updateQuery={updateQuery}
                selectPlace={selectPlace}
                locate={locate}
              />
            )}
            {state.step === 1 && <FamilyStep state={state} dispatch={dispatch} />}
            {state.step === 2 && <HomeStep state={state} dispatch={dispatch} />}
            {state.error && (
              <div role="alert" className="mt-5 rounded-xl bg-rose-100 p-3 text-sm font-semibold text-rose-900">
                {state.error}
                {!editing && state.step === 2 && (
                  <button type="button" onClick={save} className="ml-3 underline">
                    {t('onboarding.retry')}
                  </button>
                )}
              </div>
            )}
            {editing ? (
              <div className="mt-8 flex items-center justify-between gap-3 border-t border-ink/10 pt-5">
                <Link href="/settings" className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-bold">
                  <ArrowLeft size={17} />
                  {t('onboarding.back')}
                </Link>
                <button
                  type="button"
                  onClick={saveEdit}
                  disabled={state.busy || !householdId}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full bg-clean-deep px-6 font-extrabold text-white dark:text-night disabled:opacity-60"
                >
                  {state.busy ? <LoaderCircle className="animate-spin" size={17} /> : <Check size={17} />}
                  {t('onboarding.saveChanges')}
                </button>
              </div>
            ) : (
              <div className="mt-8 flex items-center justify-between gap-3 border-t border-ink/10 pt-5">
                <button
                  type="button"
                  disabled={state.step === 0}
                  onClick={() => dispatch({ type: 'step', step: state.step - 1 })}
                  className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-bold disabled:opacity-40"
                >
                  <ArrowLeft size={17} />
                  {t('onboarding.back')}
                </button>
                {state.step < 2 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (state.step === 0 && !state.draft.placeLabel) {
                        dispatch({ type: 'locationMessage', message: t('onboarding.chooseLocation') })
                        return
                      }
                      if (state.step === 1 && !members.some(m => m.nickname.trim())) {
                        dispatch({ type: 'error', error: t('onboarding.addNamedMember') })
                        return
                      }
                      dispatch({ type: 'step', step: state.step + 1 })
                    }}
                    className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-6 font-extrabold text-paper"
                  >
                    {t('onboarding.next')}
                    <ArrowRight size={17} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={save}
                    disabled={state.busy}
                    className="inline-flex min-h-12 items-center gap-2 rounded-full bg-clean-deep px-6 font-extrabold text-white dark:text-night disabled:opacity-60"
                  >
                    {state.busy ? <LoaderCircle className="animate-spin" size={17} /> : <Check size={17} />}
                    {t('onboarding.finish')}
                  </button>
                )}
              </div>
            )}
          </div>
        </SurfaceSheet>
      </div>
    </main>
  )
}
