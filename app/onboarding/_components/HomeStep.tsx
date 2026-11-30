'use client'
import type { Dispatch } from 'react'
import { Plus } from 'lucide-react'
import type { HouseholdDraft, RoomDraft } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
import { blankRoom, type Action, type State } from '../_lib/state'
import { fieldClass, label, select } from './fields'

const PRESET_SIZES = [10, 14, 20]

/** Step 3: the rooms, cooking fuel and indoor smoke sources. */
export function HomeStep({ state, dispatch }: { state: State; dispatch: Dispatch<Action> }) {
  const { t } = useLanguage()
  const { rooms } = state.draft
  return (
    <section className="onboarding-slide mt-6 space-y-5">
      <div>
        <h1 className="text-3xl font-extrabold">{t('onboarding.homeTitle')}</h1>
        <p className="mt-2 text-sm text-ink/65 dark:text-white/60">{t('onboarding.homeHelper')}</p>
      </div>
      <button
        type="button"
        onClick={() =>
          dispatch({ type: 'rooms', rooms: [{ ...blankRoom(), name: t('onboarding.roomTypes.bedroom') }] })
        }
        className="text-sm font-bold text-clean-deep underline"
      >
        {t('onboarding.defaultHome')}
      </button>
      {rooms.map((room, index) => {
        const set = (patch: Partial<RoomDraft>) =>
          dispatch({ type: 'rooms', rooms: rooms.map((r, i) => (i === index ? { ...r, ...patch } : r)) })
        const presetSize = PRESET_SIZES.includes(room.areaM2)
        return (
          <article key={index} className="grid gap-4 glass-soft rounded-2xl p-4 sm:grid-cols-2">
            <label>
              {label(t('onboarding.roomName'), t('onboarding.roomNameHelp'))}
              <input className={fieldClass} value={room.name} onChange={e => set({ name: e.target.value })} />
            </label>
            <label>
              {label(t('onboarding.roomType'), t('onboarding.roomTypeHelp'))}
              {select(
                room.kind,
                v => set({ kind: v as RoomDraft['kind'] }),
                ['bedroom', 'living', 'kitchen', 'study', 'other'].map(
                  v => [v, t(`onboarding.roomTypes.${v}`)] as [string, string],
                ),
              )}
            </label>
            <label>
              {label(t('onboarding.roomSize'), t('onboarding.roomSizeHelp'))}
              <select
                className={fieldClass}
                value={presetSize ? String(room.areaM2) : 'custom'}
                onChange={e => set({ areaM2: e.target.value === 'custom' ? 15 : Number(e.target.value) })}
              >
                <option value="10">{t('onboarding.roomSizes.small')}</option>
                <option value="14">{t('onboarding.roomSizes.medium')}</option>
                <option value="20">{t('onboarding.roomSizes.large')}</option>
                <option value="custom">{t('onboarding.roomSizes.custom')}</option>
              </select>
              {!presetSize && (
                <input
                  type="number"
                  min="3"
                  max="200"
                  inputMode="decimal"
                  aria-label={t('onboarding.roomSize')}
                  className={fieldClass}
                  value={room.areaM2}
                  onChange={e => set({ areaM2: Number(e.target.value) })}
                />
              )}
            </label>
            <label>
              {label(t('onboarding.purifier'), t('onboarding.purifierHelp'))}
              {select(String(room.purifierCadr ?? 0), v => set({ purifierCadr: Number(v) || null }), [
                ['0', t('onboarding.purifierSizes.none')],
                ['100', t('onboarding.purifierSizes.small')],
                ['180', t('onboarding.purifierSizes.medium')],
                ['300', t('onboarding.purifierSizes.large')],
              ])}
            </label>
            <label className="sm:col-span-2">
              {label(t('onboarding.windowHabit'), t('onboarding.windowHelp'))}
              {select(room.windowHabit, v => set({ windowHabit: v as RoomDraft['windowHabit'] }), [
                ['mostly_closed', t('onboarding.windows.closed')],
                ['open_morning', t('onboarding.windows.morning')],
                ['open_often', t('onboarding.windows.often')],
              ])}
            </label>
            {rooms.length > 1 && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'rooms', rooms: rooms.filter((_, i) => i !== index) })}
                className="text-left text-sm font-bold text-rose-700"
              >
                {t('onboarding.removeRoom')}
              </button>
            )}
          </article>
        )
      })}
      <button
        type="button"
        onClick={() =>
          dispatch({
            type: 'rooms',
            rooms: [...rooms, { ...blankRoom(), name: t('onboarding.roomTypes.living'), kind: 'living' }],
          })
        }
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-ink/25 px-4 text-sm font-bold"
      >
        <Plus size={16} />
        {t('onboarding.addRoom')}
      </button>
      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          {label(t('onboarding.fuel'), t('onboarding.fuelHelp'))}
          {select(
            state.draft.cookingFuel,
            v => dispatch({ type: 'patch', patch: { cookingFuel: v as HouseholdDraft['cookingFuel'] } }),
            [
              ['lpg_png', t('onboarding.fuels.lpg_png')],
              ['induction', t('onboarding.fuels.induction')],
              ['biomass', t('onboarding.fuels.biomass')],
              ['kerosene', t('onboarding.fuels.kerosene')],
            ],
          )}
        </label>
        <fieldset>
          <legend className="text-sm font-bold">{label(t('onboarding.sources'), t('onboarding.sourcesHelp'))}</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {(
              [
                ['incense', t('onboarding.incense')],
                ['mosquito_coil', t('onboarding.coil')],
                ['smoking', t('onboarding.smoking')],
              ] as const
            ).map(([key, text]) => (
              <label key={key} className="flex min-h-10 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={state.draft.indoorSources.includes(key)}
                  onChange={e =>
                    dispatch({
                      type: 'patch',
                      patch: {
                        indoorSources: e.target.checked
                          ? [...state.draft.indoorSources, key]
                          : state.draft.indoorSources.filter(v => v !== key),
                      },
                    })
                  }
                />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </section>
  )
}
