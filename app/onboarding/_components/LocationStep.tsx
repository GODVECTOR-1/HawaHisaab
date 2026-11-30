'use client'
import type { RefObject } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { Place } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
import { placeLabel, type State } from '../_lib/state'
import { fieldClass, label } from './fields'

/** Step 1: where home is, from live location or a city search. */
export function LocationStep({
  state,
  searchRef,
  sampleState,
  updateQuery,
  selectPlace,
  locate,
}: {
  state: State
  searchRef: RefObject<HTMLInputElement | null>
  sampleState: string | null
  updateQuery: (query: string) => void
  selectPlace: (place: Place) => void
  locate: () => void
}) {
  const { t } = useLanguage()
  const loading = state.busy || sampleState === 'location-loading'
  return (
    <section className="onboarding-slide relative z-10 mt-6 space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">{t('onboarding.locationTitle')}</h1>
        <p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('onboarding.locationHelper')}</p>
      </div>
      <button
        type="button"
        onClick={locate}
        disabled={loading}
        className="inline-flex min-h-12 items-center gap-2 rounded-full border border-ink/15 px-5 font-bold disabled:opacity-60"
      >
        {loading ? <LoaderCircle className="animate-spin" size={18} /> : null}
        {t('onboarding.useLocation')}
      </button>
      {state.locationMessage && (
        <p role="alert" className="rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-950">
          {state.locationMessage}
        </p>
      )}
      <div className="relative">
        <label>
          {label(t('onboarding.searchCity'), t('onboarding.searchHelp'))}
          <input
            ref={searchRef}
            role="combobox"
            aria-label={t('onboarding.searchCity')}
            aria-expanded={state.query.length > 1}
            aria-controls="places-list"
            aria-autocomplete="list"
            className={fieldClass}
            value={state.query}
            maxLength={64}
            onChange={event => updateQuery(event.target.value)}
            placeholder={t('onboarding.searchPlaceholder')}
            autoComplete="address-level2"
          />
        </label>
        {state.query.length > 1 && (
          <ul
            id="places-list"
            role="listbox"
            className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-xl border border-ink/10 bg-paper p-1 shadow-xl dark:border-white/10 dark:bg-night"
          >
            {state.searching ? (
              <li className="flex items-center gap-2 p-3 text-sm text-ink/65 dark:text-white/60" role="status">
                <LoaderCircle className="animate-spin" size={15} />
                {t('onboarding.searching')}
              </li>
            ) : state.search.length ? (
              state.search.map(place => (
                <li key={placeLabel(place)}>
                  <button
                    type="button"
                    role="option"
                    aria-selected="false"
                    onClick={() => selectPlace(place)}
                    className="min-h-11 w-full rounded-lg px-3 text-left text-sm hover:bg-clean/10"
                  >
                    <span className="font-bold">{place.name}</span>
                    {place.admin1 && <span className="text-ink/65 dark:text-white/55">, {place.admin1}</span>}
                  </button>
                </li>
              ))
            ) : (
              <li className="p-3 text-sm">{t('onboarding.noPlaces')}</li>
            )}
          </ul>
        )}
      </div>
      {state.draft.placeLabel && (
        <p className="rounded-xl bg-clean/10 p-3 text-sm font-bold">
          {t('onboarding.chosen')}: {state.draft.placeLabel}
        </p>
      )}
    </section>
  )
}
