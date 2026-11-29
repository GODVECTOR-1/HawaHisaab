'use client'

import { useSearchParams } from 'next/navigation'
import { BedDouble, BookOpen, CookingPot, DoorOpen, Leaf, RefreshCw, Sofa, Wind } from 'lucide-react'
import { ImpactChip, PlanStatusChip, Section } from '@/components/hh'
import { bandDetails } from '@/lib/aqi'
import { useLanguage } from '@/lib/i18n'
import { mockRooms } from '@/lib/household'

const iconByKind = { bedroom: BedDouble, living: Sofa, kitchen: CookingPot, study: BookOpen, other: DoorOpen }

export default function HomePage() {
  const { t } = useLanguage()
  const state = useSearchParams().get('state') ?? 'ready'
  const rooms = state === 'empty' ? [] : mockRooms
  return <div className="space-y-7 pt-2">
    <header className="sky-text"><h1 className="text-3xl font-extrabold tracking-tight">{t('home.title')}</h1><p className="mt-2 max-w-2xl text-sm text-ink/65 dark:text-white/65">{t('home.subtitle')}</p></header>
    {state === 'loading'
      ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1, 2].map(i => <div key={i} className="h-72 animate-pulse rounded-3xl bg-ink/5" />)}</div>
      : rooms.length === 0
        ? <div className="glass rounded-3xl border-dashed p-8 text-center"><h2 className="text-xl font-extrabold">{t('home.empty')}</h2><a href="/onboarding?step=3" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-ink px-5 font-bold text-paper">{t('home.addRoom')}</a></div>
        : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{rooms.map((room, index) => {
          const Icon = iconByKind[room.kind]
          const unreachable = room.minutesToSafe === null || (state === 'unreachable' && index === 1)
          const band = bandDetails[room.band]
          return <article key={room.name} className="glass rise-in rounded-3xl p-5" style={{ animationDelay: `${index * 80}ms` }}>
            <div className="flex items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-clean/10 text-clean-deep"><Icon size={20} aria-hidden="true" /></span><h2 className="font-extrabold">{t(`home.roomTypes.${room.kind}`)}</h2></div><span className="rounded-full px-3 py-1 text-xs font-extrabold" style={{ backgroundColor: band.fill, color: band.foreground }}>{t(`bands.${room.band}`)}</span></div>
            <p className="mt-5 text-[13px] font-semibold text-ink/65 dark:text-white/60">{t('home.pmEstimate', { value: room.indoorPm25 })}</p>
            <div className="mt-3 flex items-center gap-3"><span className={`grid size-14 shrink-0 place-items-center rounded-full border-[5px] text-xs font-extrabold ${unreachable ? 'border-ember/40' : 'border-clean/40'}`}>{unreachable ? '—' : `${room.minutesToSafe}m`}</span><span className="text-sm font-semibold text-ink/65 dark:text-white/70">{unreachable ? t('home.unreachableShort') : t('home.purifierSafe', { minutes: room.minutesToSafe ?? '' })}</span></div>
            <div className="mt-4 rounded-2xl bg-ink/5 p-3 dark:bg-white/5"><p className="text-sm font-extrabold">{t('home.ventilate')}</p><p className="mt-1 text-xs text-ink/65 dark:text-white/65">{t('home.ventilateNo')}</p></div>
            <p className="mt-4 text-xs font-bold text-clean-deep">{t('home.bestHour', { range: room.bestVentilation })}</p>
            <p className="mt-2 text-[13px] leading-6 text-ink/65 dark:text-white/60">{unreachable ? t('home.unreachable') : room.explanation}</p>
            <div className="mt-4 flex flex-wrap items-center gap-2"><PlanStatusChip generatedBy="rules" fallbackReason={state === 'quick-plan' ? 'timeout' : null} aiAvailable generatedAt="9:40 am" aqiAtGeneration={312} pending={false} /><ImpactChip impact={room.tip} /></div>
          </article>
        })}</div>}
    <div className="sky-text"><Section title={t('home.aroundHouse')}><ul className="grid gap-3 sm:grid-cols-3">{([['cooking', CookingPot], ['mopping', Leaf], ['incense', Wind]] as const).map(([key, ItemIcon]) => <li key={key} className="glass rounded-2xl p-4"><ItemIcon size={19} className="text-clean-deep" aria-hidden="true" /><h3 className="mt-3 font-extrabold">{t(`home.tips.${key}`)}</h3><p className="mt-1 text-xs leading-5 text-ink/65 dark:text-white/65">{t(`home.tips.${key}Body`)}</p><span className="mt-3 inline-block rounded-full bg-paper px-3 py-1 text-[11px] font-bold dark:bg-night">{t('home.notQuantified')}</span></li>)}</ul></Section></div>
    {state === 'quick-plan' && <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-bold" onClick={() => location.reload()}><RefreshCw size={15} aria-hidden="true" />{t('today.retry')}</button>}
  </div>
}
