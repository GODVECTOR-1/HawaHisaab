'use client'
import { Sparkles } from 'lucide-react'
import type { Member, Room } from '@/lib/app-data'
import type { CommuteMode } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
import { Switch } from './Switch'
import { commutes, goesOut, type Choices } from '../_lib/scenario'

/** The What-If switches; each shows only when it applies (a commute, outdoor time, a purifier, any rooms). */
export function WhatIfChoices({
  member,
  rooms,
  choices,
  set,
}: {
  member: Member
  rooms: Room[]
  choices: Choices
  set: (patch: Partial<Choices>) => void
}) {
  const { t } = useLanguage()
  const modes = [...new Set<CommuteMode>([member.commuteMode, 'metro', 'bus', 'car_ac', 'walk'])].filter(
    m => m !== 'none',
  )
  return (
    <section className="glass rounded-3xl p-5" aria-labelledby="whatif-title">
      <h2 id="whatif-title" className="flex items-center gap-2 text-xl font-extrabold">
        <Sparkles size={19} className="text-clean-deep" aria-hidden="true" />
        {t('budget.whatIf')}
      </h2>
      <p className="mt-1 text-sm text-ink/65 dark:text-white/60">{t('budget.whatIfHelp')}</p>

      {commutes(member) && (
        <fieldset className="mt-5">
          <legend className="text-sm font-extrabold">{t('budget.commuteMode')}</legend>
          <div className="mt-2 grid grid-cols-5 gap-1 rounded-2xl bg-ink/5 p-1 dark:bg-white/10">
            {modes.map(mode => (
              <label key={mode} className="relative">
                <input
                  type="radio"
                  name="mode"
                  value={mode}
                  checked={choices.mode === mode}
                  onChange={() => set({ mode })}
                  className="peer sr-only"
                />
                <span className="grid min-h-11 cursor-pointer place-items-center rounded-xl px-1 text-center text-xs font-extrabold transition-colors peer-checked:bg-paper peer-checked:shadow-sm peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-clean-deep dark:peer-checked:bg-night">
                  {t(`onboarding.modes.${mode}`)}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-4">
        {goesOut(member) && (
          <Switch
            label={t('budget.moveOutdoor')}
            checked={choices.moveOutdoor}
            onChange={moveOutdoor => set({ moveOutdoor })}
          />
        )}
        {commutes(member) && <Switch label={t('budget.n95')} checked={choices.n95} onChange={n95 => set({ n95 })} />}
        {rooms
          .filter(r => r.purifierCadr)
          .map(room => (
            <Switch
              key={room.id}
              label={t('budget.purifier', { room: room.name })}
              checked={choices.purifiers[room.id] ?? false}
              onChange={on => set({ purifiers: { ...choices.purifiers, [room.id]: on } })}
            />
          ))}
        {rooms.length > 0 && (
          <Switch
            label={t('budget.windows')}
            checked={choices.windowsClosed}
            onChange={windowsClosed => set({ windowsClosed })}
          />
        )}
      </div>
    </section>
  )
}
