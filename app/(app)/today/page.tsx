'use client'

import Link from 'next/link'
import { ArrowRight, Home, RefreshCw } from 'lucide-react'
import {
  AqiHero,
  BreathRing,
  EstimateSheet,
  HourStrip,
  ImpactChip,
  PlanStatusChip,
  Section,
  SurfaceSheet,
} from '@/components/hh'
import { useSkyNow } from '@/components/app/sky'
import { errorCopy } from '@/lib/api'
import { memberOf, useAppData, type Household } from '@/lib/app-data'
import { roomState } from '@/lib/core/indoor'
import type { RoomDraft } from '@/lib/core/schemas'
import { formatClock, hourIst } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'
import { badgeProps, compass, timeLabel, topMoves } from '@/lib/ui-format'

/** A home without room data: one closed, unfiltered 12 m² room (the onboarding "Skip" default). */
const DEFAULT_ROOM: RoomDraft = {
  name: '',
  kind: 'bedroom',
  areaM2: 12,
  heightM: 2.8,
  purifierCadr: null,
  windowHabit: 'mostly_closed',
}

/** The indoor card from lib/core (no Gemini): the first bedroom, else the first room, else the default home. */
function indoorCard(household: Household, today: number[]) {
  const room = household.rooms.find(r => r.kind === 'bedroom') ?? household.rooms[0]
  return { room: room ?? null, ...roomState(room ?? DEFAULT_ROOM, today, hourIst(new Date())) }
}

export default function TodayPage() {
  const { t, lang } = useLanguage()
  const { household, householdError, air, airError, plan, planError, planPending, retryPlan } = useAppData()
  const { live, condition, isDay, band } = useSkyNow()
  const weather = live && {
    temperature: Math.round(live.tempC),
    humidity: Math.round(live.humidityPct),
    wind: Math.round(live.windKmh),
    direction: compass(live.windDirDeg),
    source: 'Open-Meteo',
    condition,
    isDay,
  }
  const moves = plan ? topMoves(plan) : new Map()
  const members =
    plan && household
      ? plan.members.flatMap(m => {
          const person = memberOf(household, m.memberId)
          return person ? [{ ...m, person, best: moves.get(m.memberId) }] : []
        })
      : []
  const indoor = household && air?.today ? indoorCard(household, air.today) : null
  const points = (air?.outlook ?? []).slice(0, 24).map(p => ({ ...p, time: p.time.slice(11, 16) }))
  const windows = (air?.cleanWindows ?? []).flatMap(w => {
    const start = points.findIndex(p => p.time === w.start)
    return start < 0
      ? []
      : [
          {
            start,
            end: start + Math.max(1, Number(w.end.slice(0, 2)) - Number(w.start.slice(0, 2))),
            leastBad: w.leastBad,
          },
        ]
  })
  const firstWindow = air?.cleanWindows[0]
  const names =
    household?.members
      .map(m => m.nickname)
      .slice(0, 2)
      .join(', ') ?? ''
  const noAir = !air && Boolean(airError)

  return (
    <div className="relative isolate">
      <div className="relative z-10 grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)] lg:items-start">
        <section className={noAir ? 'min-w-0 lg:col-span-2' : 'min-w-0 lg:sticky lg:top-4'}>
          {householdError ? (
            <div role="alert" className="rounded-[1.6rem] border border-amber-300 bg-amber-50 p-5 text-amber-950">
              <h1 className="text-xl font-extrabold">{t('common.genericError')}</h1>
              <button
                type="button"
                onClick={() => location.reload()}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-900 px-4 text-sm font-bold text-white"
              >
                <RefreshCw size={15} />
                {t('today.retry')}
              </button>
            </div>
          ) : noAir ? (
            <div role="alert" className="rounded-[1.6rem] border border-amber-300 bg-amber-50 p-5 text-amber-950">
              <h1 className="text-xl font-extrabold">{t('today.noAir')}</h1>
              <p className="mt-2 text-sm">{errorCopy(airError, t)}</p>
              <button
                type="button"
                onClick={() => location.reload()}
                className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-900 px-4 text-sm font-bold text-white"
              >
                <RefreshCw size={15} />
                {t('today.retry')}
              </button>
            </div>
          ) : !air ? (
            <div
              className="h-[420px] animate-pulse rounded-[1.6rem] bg-ink/10 sm:h-[360px] lg:h-[420px]"
              role="status"
              aria-label={t('today.loadingAir')}
            />
          ) : (
            <AqiHero
              aqi={air.now.aqi}
              band={band}
              label={t(`bands.${band}`)}
              source={badgeProps(air.now.source, lang)}
              weather={weather}
              updatedAt={timeLabel(air.updatedAt, lang)}
            />
          )}
        </section>

        <SurfaceSheet className="min-w-0 lg:rounded-[var(--radius-sheet)]">
          <div className="divide-y divide-ink/5 dark:divide-white/5">
            <Section title={t('today.moves')}>
              {plan && (
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <PlanStatusChip
                    generatedBy={plan.cached ? 'cache' : plan.generatedBy === 'gemini' ? 'ai' : 'rules'}
                    fallbackReason={plan.fallbackReason}
                    aiAvailable={plan.aiAvailable}
                    generatedAt={timeLabel(plan.generatedAt, lang)}
                    aqiAtGeneration={plan.air.aqi}
                    pending={planPending}
                    onRetry={retryPlan}
                  />
                  {air?.now.source.stale && (
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                      {t('common.staleHours')}
                    </span>
                  )}
                </div>
              )}
              {!plan ? (
                planError ? (
                  <p role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-950">
                    {errorCopy(planError, t)}
                  </p>
                ) : (
                  <div role="status">
                    <p className="sr-only">{t('today.writing', { names })}</p>
                    <ul className="space-y-2" aria-hidden="true">
                      {(household?.members ?? [null]).map((m, i) => (
                        <li key={m?.id ?? i} className="h-[100px] animate-pulse rounded-2xl bg-ink/5" />
                      ))}
                    </ul>
                  </div>
                )
              ) : (
                <ul className="space-y-2">
                  {members.map(({ memberId, person, best, summary }, index) => (
                    <li key={memberId} className="rise-in" style={{ animationDelay: `${index * 70}ms` }}>
                      <Link
                        href={`/budget/${memberId}`}
                        className="glass-soft group flex gap-3 rounded-2xl p-3 transition hover:border-clean/60 hover:shadow-sm"
                      >
                        <span
                          className="grid size-11 shrink-0 place-items-center rounded-full bg-breath text-xl"
                          aria-hidden="true"
                        >
                          {person.avatar}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-ink/65 dark:text-white/55">
                              {person.nickname}
                            </span>
                            <ArrowRight
                              size={15}
                              className="shrink-0 text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-clean-deep"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="mt-0.5 block text-[15px] font-bold leading-snug">
                            {best?.text ?? summary}
                          </span>
                          {best && (
                            <span className="mt-2 block">
                              <ImpactChip impact={best.impact} />
                            </span>
                          )}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            {!plan && household && !planError && (
              <Section title={t('today.familyRings')}>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
                  {household.members.map(m => (
                    <li key={m.id} className="h-[236px] animate-pulse rounded-2xl bg-ink/[.03] dark:bg-white/5" />
                  ))}
                </ul>
              </Section>
            )}
            {members.length > 0 && (
              <Section title={t('today.familyRings')}>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
                  {members.map(({ memberId, person, best, budget }, index) => (
                    <li key={memberId} className="rise-in" style={{ animationDelay: `${index * 90}ms` }}>
                      <Link
                        href={`/budget/${memberId}`}
                        className="flex h-full min-w-0 flex-col items-center rounded-2xl bg-ink/[.03] p-3 text-center transition hover:bg-clean/10 dark:bg-white/5"
                      >
                        <span className="text-xl" aria-hidden="true">
                          {person.avatar}
                        </span>
                        <span className="mt-1 text-xs font-extrabold">{person.nickname}</span>
                        <BreathRing
                          interactive={false}
                          size={104}
                          value={noAir ? null : budget.cigToday}
                          mode="cigarettes"
                          max={4}
                          label={t('today.cigarettes')}
                        />
                        <span className="mt-2 line-clamp-2 text-xs font-semibold">{best?.text}</span>
                        <span className="mt-1 text-[11px] font-bold text-good-delta">
                          {noAir || best?.impact.deltaCig == null
                            ? '—'
                            : `${Math.abs(best.impact.deltaCig).toFixed(1)} ${t('today.saved')}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {points.length > 0 && (
              <Section title={t('sections.hourly')}>
                <div className="rounded-2xl bg-ink/[.03] p-3 dark:bg-white/5">
                  <HourStrip
                    points={points}
                    windows={windows}
                    now={0}
                    range={
                      firstWindow
                        ? `${formatClock(firstWindow.start, lang)}–${formatClock(firstWindow.end, lang)}`
                        : undefined
                    }
                  />
                </div>
              </Section>
            )}

            <div className="space-y-3 py-6">
              {indoor && (
                <Link
                  href="/home"
                  className="glass-soft flex items-center gap-3 rounded-2xl p-4 transition hover:border-clean/60"
                >
                  <span className="grid size-11 place-items-center rounded-xl bg-clean/10 text-clean-deep">
                    <Home aria-hidden="true" />
                  </span>
                  <span className="flex-1">
                    <span className="block text-xs font-bold text-ink/65 dark:text-white/55">
                      {t('today.indoor')}
                      {indoor.room ? '' : ` · ${t('today.defaultHome')}`}
                    </span>
                    <span className="block font-extrabold">
                      {indoor.room?.name ?? t('home.roomTypes.bedroom')} ·{' '}
                      {indoor.minutesToSafe === null
                        ? t('home.unreachableShort')
                        : t('today.safeIn', { minutes: indoor.minutesToSafe })}
                    </span>
                    <span className="mt-1 block text-xs">
                      {indoor.ventilateNow ? t('today.ventilateYes') : t('today.ventilateNo')}
                    </span>
                  </span>
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
              )}
              <Link
                href="/family"
                className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-extrabold text-paper transition hover:opacity-90"
              >
                {t('today.fullPlan')}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <footer className="flex flex-wrap items-center gap-2 pt-4 text-xs text-ink/65 dark:text-white/55">
              <span>{t('today.disclaimer')}</span>
              <EstimateSheet />
            </footer>
          </div>
        </SurfaceSheet>
      </div>
    </div>
  )
}
