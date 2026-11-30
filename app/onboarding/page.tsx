'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useReducer, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { LangToggle, SurfaceSheet } from '@/components/hh'
import SoftAurora from '@/components/hh/SoftAurora'
import { ThemeToggle, useIsDark } from '@/components/hh/ThemeToggle'
import { useLanguage } from '@/lib/i18n'
import type { Place } from '@/lib/core/schemas'

import { createHousehold, isRateLimited, loadSavedHousehold, named, updateHousehold } from './_lib/household'
import { locateInIndia, round2 } from './_lib/locate'
import { initialState, initialStep, placeLabel, reducer } from './_lib/state'
import { usePlaceSearch } from './_lib/usePlaceSearch'
import { FamilyStep } from './_components/FamilyStep'
import { HomeStep } from './_components/HomeStep'
import { LocationStep } from './_components/LocationStep'
import { EditFooter, StepProgress, WizardFooter } from './_components/StepNav'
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
  // ?edit=location|family|home (Settings): one step of the saved household, saved with update/insert/delete.
  const editing = (['location', 'family', 'home'] as const).find(e => e === params.get('edit')) ?? null
  const [householdId, setHouseholdId] = useState<string | null>(null)
  const [state, dispatch] = useReducer(
    reducer,
    {
      step: initialStep(editing, params.get('step')),
      lang,
      bedroomName: t('onboarding.roomTypes.bedroom'),
      sample: sampleState,
    },
    initialState,
  )
  const updateQuery = usePlaceSearch(dispatch)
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
    void loadSavedHousehold().then(saved => {
      if (!live) return
      if (!saved) return router.replace('/onboarding')
      setHouseholdId(saved.id)
      dispatch({ type: 'restore', draft: saved.draft })
    })
    return () => {
      live = false
    }
  }, [editing, router])
  const selectPlace = (place: Place) => {
    dispatch({ type: 'location', lat: round2(place.lat), lon: round2(place.lon), label: placeLabel(place) })
    updateQuery('')
  }
  const locate = () => {
    dispatch({ type: 'busy', busy: true })
    dispatch({ type: 'locationMessage', message: '' })
    void locateInIndia().then(fix => {
      dispatch({ type: 'busy', busy: false })
      if (fix === 'denied') {
        dispatch({ type: 'locationMessage', message: t('onboarding.locationDenied') })
        searchRef.current?.focus()
      } else if (fix === 'outside') {
        dispatch({ type: 'locationMessage', message: t('onboarding.outsideIndia') })
      } else {
        const label = `${fix.lat.toFixed(2)}, ${fix.lon.toFixed(2)} · ${t('onboarding.countryIndia')}`
        dispatch({ type: 'location', ...fix, label })
      }
    })
  }
  /** Runs one save; on success goes to Today, on failure shows the message and re-enables the button. */
  const run = async (write: () => Promise<void>) => {
    dispatch({ type: 'busy', busy: true })
    dispatch({ type: 'error', error: '' })
    try {
      await write()
      router.push('/today')
    } catch (err) {
      dispatch({ type: 'error', error: t(isRateLimited(err) ? 'onboarding.rateLimited' : 'onboarding.saveError') })
      dispatch({ type: 'busy', busy: false })
    }
  }
  const save = () => run(() => createHousehold(state.draft, lang))
  const saveEdit = async () => {
    if (!householdId) return
    if (!state.draft.placeLabel) {
      dispatch({ type: 'locationMessage', message: t('onboarding.chooseLocation') })
      return
    }
    if (!named(state.draft).members.length) {
      dispatch({ type: 'error', error: t('onboarding.addNamedMember') })
      return
    }
    await run(() => updateHousehold(householdId, state.draft, lang))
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
            {!editing && <StepProgress step={state.step} />}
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
              <EditFooter busy={state.busy} ready={Boolean(householdId)} onSave={() => void saveEdit()} />
            ) : (
              <WizardFooter state={state} dispatch={dispatch} onFinish={() => void save()} />
            )}
          </div>
        </SurfaceSheet>
      </div>
    </main>
  )
}
