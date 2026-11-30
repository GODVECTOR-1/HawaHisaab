'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { BedDouble, BookOpen, CookingPot, DoorOpen, Leaf, RefreshCw, Sofa, Wind } from 'lucide-react'
import { ImpactChip, PlanStatusChip, Section } from '@/components/hh'
import { api, errorCopy } from '@/lib/api'
import { bandDetails } from '@/lib/aqi'
import { useAppData } from '@/lib/app-data'
import type { RoomCoachResponse } from '@/lib/core/schemas'
import { formatClock } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'

const iconByKind = { bedroom: BedDouble, living: Sofa, kitchen: CookingPot, study: BookOpen, other: DoorOpen }

/** Room Coach (PRD F7): lib/core numbers per room from /api/room-coach, with Gemini's (or the template's) explanation and tips. */
export default function HomePage() {
  const { t, lang } = useLanguage()
  const { household } = useAppData()
  const [coach, setCoach] = useState<{ key: string; value?: RoomCoachResponse; error?: unknown } | null>(null)
  const [tries, setTries] = useState(0)
  const householdId = household?.id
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
  const pending = key !== null && coach?.key !== key
  const data = coach?.value
  const error = coach?.key === key ? coach.error : null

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
              onRetry={() => setTries(n => n + 1)}
            />
          </div>
        )}
      </header>
      {!data ? (
        error ? (
          <div role="alert" className="rounded-3xl bg-amber-50 p-5 text-amber-950">
            <p className="font-bold">{errorCopy(error, t)}</p>
            <button
              type="button"
              onClick={() => setTries(n => n + 1)}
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
        )
      ) : data.rooms.length === 0 ? (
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
          {data.rooms.map((room, index) => {
            const Icon = iconByKind[room.kind as keyof typeof iconByKind] ?? DoorOpen
            const band = bandDetails[room.band]
            const minutes = room.minutesToSafe
            return (
              <article
                key={room.roomId}
                className="glass rise-in rounded-3xl p-5"
                style={{ animationDelay: `${index * 80}ms` }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-clean/10 text-clean-deep">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <h2 className="truncate font-extrabold">{room.name}</h2>
                  </div>
                  <span
                    className="shrink-0 rounded-full px-3 py-1 text-xs font-extrabold"
                    style={{ backgroundColor: band.fill, color: band.foreground }}
                  >
                    {t(`bands.${room.band}`)}
                  </span>
                </div>
                <p className="mt-5 text-[13px] font-semibold text-ink/65 dark:text-white/60">
                  {t('home.pmEstimate', { value: room.indoorPm25Now })}
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <span
                    className={`grid size-14 shrink-0 place-items-center rounded-full border-[5px] text-xs font-extrabold ${minutes === null ? 'border-ember/40' : 'border-clean/40'}`}
                  >
                    {minutes === null ? '—' : `${minutes}m`}
                  </span>
                  <span className="text-sm font-semibold text-ink/65 dark:text-white/70">
                    {minutes === null
                      ? t('home.notToday')
                      : minutes === 0
                        ? t('home.safeNow')
                        : t('home.safeIn', { minutes })}
                  </span>
                </div>
                <div className="mt-4 rounded-2xl bg-ink/5 p-3 dark:bg-white/5">
                  <p className="text-sm font-extrabold">
                    {t('home.ventilate')} {room.ventilateNow ? t('home.yes') : t('home.no')}
                  </p>
                  <p className="mt-1 text-xs text-ink/65 dark:text-white/65">{room.ventilateReason}</p>
                </div>
                {room.bestVentilationHour && (
                  <p className="mt-4 text-xs font-bold text-clean-deep">
                    {t('home.bestHour', { range: formatClock(room.bestVentilationHour, lang) })}
                  </p>
                )}
                <p className="mt-2 text-[13px] leading-6 text-ink/65 dark:text-white/60">{room.explanation}</p>
                {room.tips.length > 0 && (
                  <ul className="mt-4 space-y-2">
                    {room.tips.map(tip => (
                      <li key={tip.actionId} className="rounded-2xl bg-ink/[.03] p-3 dark:bg-white/5">
                        <p className="text-sm font-bold leading-snug">{tip.text}</p>
                        <div className="mt-2">
                          <ImpactChip impact={tip.impact} />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            )
          })}
        </div>
      )}
      <div className="sky-text">
        <Section title={t('home.aroundHouse')}>
          <ul className="grid gap-3 sm:grid-cols-3">
            {(
              [
                ['cooking', CookingPot],
                ['mopping', Leaf],
                ['incense', Wind],
              ] as const
            ).map(([tip, ItemIcon]) => (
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
