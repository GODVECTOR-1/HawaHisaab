'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { CookingPot, Leaf, RefreshCw, Wind } from 'lucide-react'
import { PlanStatusChip, Section } from '@/components/hh'
import { api, errorCopy } from '@/lib/api'
import { useAppData } from '@/lib/app-data'
import type { Lang, RoomCoachResponse } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
import { RoomCard } from './_components/RoomCard'

const HOUSE_TIPS = [
  ['cooking', CookingPot],
  ['mopping', Leaf],
  ['incense', Wind],
] as const

/**
 * The Room Coach for this household and language. A retry keeps the last answer on screen while it reloads;
 * `pending` is true until the answer for the current household, language and try arrives.
 */
function useRoomCoach(householdId: string | undefined, lang: Lang) {
  const [coach, setCoach] = useState<{ key: string; value?: RoomCoachResponse; error?: unknown } | null>(null)
  const [tries, setTries] = useState(0)
  const key = householdId ? `${householdId}:${lang}:${tries}` : null
  useEffect(() => {
    if (!householdId || !key) return
    let live = true
    api.roomCoach({ householdId, lang }).then(
      value => live && setCoach({ key, value }),
      error => live && setCoach(prev => ({ key, value: prev?.value, error })),
    )
    return () => {
      live = false
    }
  }, [householdId, lang, key])
  return {
    data: coach?.value,
    error: coach?.key === key ? coach.error : null,
    pending: key !== null && coach?.key !== key,
    retry: () => setTries(n => n + 1),
  }
}

/** Room Coach (PRD F7): lib/core numbers per room from /api/room-coach, with Gemini's (or the template's) explanation and tips. */
export default function HomePage() {
  const { t, lang } = useLanguage()
  const { household } = useAppData()
  const { data, error, pending, retry } = useRoomCoach(household?.id, lang)

  return (
    <div className="space-y-7 pt-2">
      <header className="sky-text">
        <h1 className="text-3xl font-extrabold tracking-tight">{t('home.title')}</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink/65 dark:text-white/65">{t('home.subtitle')}</p>
        {data && data.rooms.length > 0 && (
          <div className="mt-3">
            <PlanStatusChip
              generatedBy={data.generatedBy === 'gemini' ? 'ai' : 'rules'}
              fallbackReason={data.fallbackReason}
              aiAvailable={data.aiAvailable}
              pending={pending}
              onRetry={retry}
            />
          </div>
        )}
      </header>
      {data ? (
        data.rooms.length === 0 ? (
          <div className="glass rounded-3xl border-dashed p-8 text-center">
            <h2 className="text-xl font-extrabold">{t('home.empty')}</h2>
            <Link
              href="/onboarding?edit=home"
              className="mt-4 inline-flex min-h-11 items-center rounded-full bg-ink px-5 font-bold text-paper"
            >
              {t('home.addRoom')}
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.rooms.map((room, index) => (
              <RoomCard key={room.roomId} room={room} index={index} />
            ))}
          </div>
        )
      ) : error ? (
        <div role="alert" className="rounded-3xl bg-amber-50 p-5 text-amber-950">
          <p className="font-bold">{errorCopy(error, t)}</p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-900 px-4 text-sm font-bold text-white"
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t('today.retry')}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="status" aria-label={t('home.loading')}>
          {[1, 2].map(i => (
            <div key={i} className="h-72 animate-pulse rounded-3xl bg-ink/5" />
          ))}
        </div>
      )}
      <div className="sky-text">
        <Section title={t('home.aroundHouse')}>
          <ul className="grid gap-3 sm:grid-cols-3">
            {HOUSE_TIPS.map(([tip, ItemIcon]) => (
              <li key={tip} className="glass rounded-2xl p-4">
                <ItemIcon size={19} className="text-clean-deep" aria-hidden="true" />
                <h3 className="mt-3 font-extrabold">{t(`home.tips.${tip}`)}</h3>
                <p className="mt-1 text-xs leading-5 text-ink/65 dark:text-white/65">{t(`home.tips.${tip}Body`)}</p>
                <span className="mt-3 inline-block rounded-full bg-paper px-3 py-1 text-[11px] font-bold dark:bg-night">
                  {t('home.notQuantified')}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  )
}
