'use client'

import { useState } from 'react'
import { ArrowUpRight, House, Wind } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'

export function ActionCards() {
  const { t } = useLanguage()
  const [selected, setSelected] = useState('')
  const toggle = (action: string) => setSelected(current => (current === action ? '' : action))

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <button
        type="button"
        aria-pressed={selected === 'walk'}
        onClick={() => toggle('walk')}
        className={`min-h-16 rounded-2xl border px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clean-deep ${selected === 'walk' ? 'border-clean/30 bg-breath/30 text-ink' : 'border-ink/10 bg-transparent text-ink dark:border-white/10 dark:text-white'}`}
      >
        <span className="flex items-start justify-between gap-3">
          <span className="text-sm font-extrabold">{t('common.householdMove')}</span>
          <ArrowUpRight size={18} aria-hidden="true" />
        </span>
        <span className="mt-1 block text-xs opacity-65">{t('common.percent', { value: 32 })}</span>
      </button>
      <button
        type="button"
        aria-pressed={selected === 'mask'}
        onClick={() => toggle('mask')}
        className={`min-h-16 rounded-2xl border px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clean-deep ${selected === 'mask' ? 'border-clean/30 bg-breath/30 text-ink' : 'border-ink/10 bg-transparent text-ink dark:border-white/10 dark:text-white'}`}
      >
        <span className="flex items-start justify-between gap-3">
          <span className="text-sm font-extrabold">{t('common.moveMask')}</span>
          <Wind size={18} aria-hidden="true" />
        </span>
        <span className="mt-1 block text-xs opacity-65">{t('common.profile')}</span>
      </button>
    </div>
  )
}

export function IndoorCard() {
  const { t } = useLanguage()
  const [checked, setChecked] = useState(false)

  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => setChecked(value => !value)}
      className="flex min-h-24 w-full items-center justify-between gap-4 rounded-card bg-breath/35 p-5 text-left text-ink shadow-sm ring-1 ring-clean/15 hover:bg-breath/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clean-deep dark:bg-clean/10 dark:text-white"
    >
      <span className="flex items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-paper/80 dark:bg-white/10">
          <House size={21} aria-hidden="true" />
        </span>
        <span>
          <span className="block font-extrabold">{t('common.indoorAdvice')}</span>
          <span className="mt-1 block text-sm opacity-65">
            {checked ? t('common.roomGood') : t('common.roomModerate')}
          </span>
        </span>
      </span>
      <span className="grid size-11 place-items-center rounded-full bg-paper/70 dark:bg-night/70" aria-hidden="true">
        {checked ? '✓' : '+'}
      </span>
    </button>
  )
}

export function RoomCard() {
  const { t } = useLanguage()
  const [checked, setChecked] = useState(false)

  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => setChecked(value => !value)}
      className="flex min-h-20 w-full items-center justify-between gap-4 py-4 text-left text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-clean-deep dark:text-white"
    >
      <span>
        <span className="block text-sm font-extrabold">{t('common.roomName')}</span>
        <span className="mt-1 block text-xs opacity-65">
          {checked ? t('common.roomModerate') : t('common.roomStatus')}
        </span>
      </span>
      <span className="rounded-full bg-breath px-3 py-1 text-xs font-extrabold text-ink">
        {checked ? t('common.roomModerate') : t('common.roomGood')}
      </span>
    </button>
  )
}
