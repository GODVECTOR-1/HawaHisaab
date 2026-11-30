'use client'
import { AqiHero, PlanStatusChip, Section } from '@/components/hh'
import { useSkyNow } from '@/components/app/sky'
import { errorCopy } from '@/lib/api'
import { useAppData } from '@/lib/app-data'
import { useLanguage } from '@/lib/i18n'
import { badgeProps, compass, timeLabel } from '@/lib/ui-format'
import type { PlanMemberRow } from '../_lib/today'
import { MemberMoves, RetryAlert } from './TodayCards'

/** The AQI hero with today's weather, or the household / air error with Retry, or its loading placeholder. */
export function AirPanel({ noAir }: { noAir: boolean }) {
  const { t, lang } = useLanguage()
  const { householdError, air, airError } = useAppData()
  const { live, condition, isDay, band } = useSkyNow()
  if (householdError) return <RetryAlert title={t('common.genericError')} />
  if (noAir) return <RetryAlert title={t('today.noAir')} detail={errorCopy(airError, t)} />
  if (!air)
    return (
      <div
        className="h-[420px] animate-pulse rounded-[1.6rem] bg-ink/10 sm:h-[360px] lg:h-[420px]"
        role="status"
        aria-label={t('today.loadingAir')}
      />
    )
  const weather = live && {
    temperature: Math.round(live.tempC),
    humidity: Math.round(live.humidityPct),
    wind: Math.round(live.windKmh),
    direction: compass(live.windDirDeg),
    source: 'Open-Meteo',
    condition,
    isDay,
  }
  return (
    <AqiHero
      aqi={air.now.aqi}
      band={band}
      label={t(`bands.${band}`)}
      source={badgeProps(air.now.source, lang)}
      weather={weather}
      updatedAt={timeLabel(air.updatedAt, lang)}
    />
  )
}

/** "Today's moves": where the plan came from, then each member's top move (or the error, or a placeholder). */
export function MovesSection({ members }: { members: PlanMemberRow[] }) {
  const { t, lang } = useLanguage()
  const { household, air, plan, planError, planPending, retryPlan } = useAppData()
  const names =
    household?.members
      .map(m => m.nickname)
      .slice(0, 2)
      .join(', ') ?? ''
  return (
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
      {plan ? (
        <MemberMoves members={members} />
      ) : planError ? (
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
      )}
    </Section>
  )
}
