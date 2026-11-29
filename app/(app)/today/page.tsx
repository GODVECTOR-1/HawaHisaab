'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ArrowRight, Home, RefreshCw } from 'lucide-react'
import { AqiHero, BreathRing, EstimateSheet, HourStrip, ImpactChip, PlanStatusChip, Section, SourceBadge, SurfaceSheet } from '@/components/hh'
import { useLanguage } from '@/lib/i18n'
import { airResponse, cleanestStart, memberById, mockRooms, planResponse } from '@/lib/household'
import { useSkyNow } from '@/components/app/sky'

export default function TodayPage() {
  const { t } = useLanguage()
  const state = useSearchParams().get('state') ?? 'ready'
  const { live, condition, isDay, band } = useSkyNow()
  const airUnavailable = state === 'no-air-data'
  const loading = state === 'loading'
  const weather = live && { temperature: live.tempC, humidity: live.humidityPct, wind: live.windKmh, direction: 'NW', source: 'Open-Meteo', condition, isDay }
  const members = planResponse.members.flatMap(member => { const person = memberById(member.memberId); return person ? [{ ...member, person, best: member.slots.flatMap(slot => slot.items).filter(item => item.kind === 'do').sort((a, b) => (a.impact.deltaCig ?? 0) - (b.impact.deltaCig ?? 0))[0] }] : [] })
  const bedroom = mockRooms[0]

  return <div className="relative isolate">
    <div className="relative z-10 grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)] lg:items-start">
      <section className={airUnavailable ? 'min-w-0 lg:col-span-2' : 'min-w-0 lg:sticky lg:top-4'}>
        {airUnavailable
          ? <div role="alert" className="rounded-[1.6rem] border border-amber-300 bg-amber-50 p-5 text-amber-950"><h1 className="text-xl font-extrabold">{t('today.noAir')}</h1><p className="mt-2 text-sm">{t('today.lastKnown')}: 312 AQI · 2:05 pm</p><button type="button" onClick={() => location.reload()} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-900 px-4 text-sm font-bold text-white"><RefreshCw size={15} />{t('today.retry')}</button></div>
          : loading
            ? <div className="h-64 animate-pulse rounded-[1.6rem] bg-ink/10" role="status" aria-label={t('today.loadingAir')} />
            : <AqiHero aqi={airResponse.now.aqi} band={band} label={t(`bands.${band}`)} source={airResponse.now.source} weather={weather} updatedAt={state === 'stale' ? '12:05 pm' : airResponse.updatedAt} />}
      </section>

      <SurfaceSheet className="min-w-0 lg:rounded-[var(--radius-sheet)]"><div className="divide-y divide-ink/5 dark:divide-white/5">
        <Section title={t('today.moves')}>
          <div className="mb-3 flex flex-wrap items-center gap-2"><PlanStatusChip generatedBy={state === 'cached-plan' ? 'cache' : 'rules'} fallbackReason={state === 'quick-plan-timeout' ? 'timeout' : null} aiAvailable={state !== 'ai-unavailable'} generatedAt={planResponse.generatedAt} aqiAtGeneration={airResponse.now.aqi} pending={loading} onRetry={state === 'quick-plan-timeout' || state === 'rate-limited' ? () => location.reload() : undefined} />{state === 'stale' && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">{t('common.staleHours')}</span>}</div>
          {loading
            ? <div className="animate-pulse rounded-2xl bg-ink/5 p-4 text-sm" role="status">{t('today.writing')}</div>
            : <ul className="space-y-2">{members.map(({ memberId, person, best, summary }, index) => <li key={memberId} className="rise-in" style={{ animationDelay: `${index * 70}ms` }}>
              <Link href={`/budget/${memberId}`} className="glass-soft group flex gap-3 rounded-2xl p-3 transition hover:border-clean/60 hover:shadow-sm">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-breath text-xl" aria-hidden="true">{person.avatar}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="text-xs font-extrabold text-ink/65 dark:text-white/55">{person.nickname}</span><ArrowRight size={15} className="shrink-0 text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-clean-deep" aria-hidden="true" /></span>
                  <span className="mt-0.5 block text-[15px] font-bold leading-snug">{best?.text ?? summary}</span>
                  {best && <span className="mt-2 block"><ImpactChip impact={best.impact} /></span>}
                </span>
              </Link></li>)}</ul>}
        </Section>

        <Section title={t('today.familyRings')}>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">{members.map(({ memberId, person, best, budget }, index) => <li key={memberId} className="rise-in" style={{ animationDelay: `${index * 90}ms` }}>
            <Link href={`/budget/${memberId}`} aria-label={t('today.budgetLink', { name: person.nickname })} className="flex h-full min-w-0 flex-col items-center rounded-2xl bg-ink/[.03] p-3 text-center transition hover:bg-clean/10 dark:bg-white/5">
              <span className="text-xl" aria-hidden="true">{person.avatar}</span><span className="mt-1 text-xs font-extrabold">{person.nickname}</span>
              <BreathRing interactive={false} size={104} value={airUnavailable ? null : budget.cigToday} mode="cigarettes" max={4} label={t('today.cigarettes')} />
              <span className="mt-2 line-clamp-2 text-xs font-semibold">{best?.text}</span>
              <span className="mt-1 text-[11px] font-bold text-good-delta">{airUnavailable || !best ? '—' : `${Math.abs(best.impact.deltaCig ?? 0).toFixed(1)} ${t('today.saved')}`}</span>
            </Link></li>)}</ul>
        </Section>

        <Section title={t('sections.hourly')}>
          <div className="rounded-2xl bg-ink/[.03] p-3 dark:bg-white/5"><HourStrip points={airResponse.outlook} windows={[{ start: cleanestStart, end: cleanestStart + 2, leastBad: true }]} now={15} /></div>
        </Section>

        <div className="space-y-3 py-6">
          <Link href="/home" className="glass-soft flex items-center gap-3 rounded-2xl p-4 transition hover:border-clean/60"><span className="grid size-11 place-items-center rounded-xl bg-clean/10 text-clean-deep"><Home aria-hidden="true" /></span><span className="flex-1"><span className="block text-xs font-bold text-ink/65 dark:text-white/55">{t('today.indoor')}</span><span className="block font-extrabold">{t('home.roomTypes.bedroom')} · {t('today.safeIn', { minutes: bedroom.minutesToSafe ?? '—' })}</span><span className="mt-1 block text-xs">{t('today.ventilateNo')}</span></span><ArrowRight size={18} aria-hidden="true" /></Link>
          <Link href="/family" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-extrabold text-paper transition hover:opacity-90">{t('today.fullPlan')}<ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <footer className="flex flex-wrap items-center gap-2 pt-4 text-xs text-ink/65 dark:text-white/55"><span>{t('today.disclaimer')}</span><EstimateSheet /></footer>
      </div></SurfaceSheet>
    </div>
    <div className="relative z-10 mt-4 flex flex-wrap items-center gap-2 text-xs">
      {state === 'model-estimate' && <SourceBadge kind="model_estimate" name="Open-Meteo" />}
      {state === 'ai-busy' && <span className="rounded-full bg-amber-100 px-3 py-1 font-bold">{t('today.aiBusy')}</span>}
      {state === 'ai-unavailable' && <span className="rounded-full bg-ink/5 px-3 py-1 font-bold">{t('today.aiUnavailable')}</span>}
      {state === 'rate-limited' && <span role="alert" className="text-rose-800">{t('today.rateLimited', { minutes: 5 })}</span>}
    </div>
  </div>
}
