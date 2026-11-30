'use client'
import Link from 'next/link'
import { ArrowRight, Home, RefreshCw } from 'lucide-react'
import { BreathRing, ImpactChip } from '@/components/hh'
import { useLanguage } from '@/lib/i18n'
import type { indoorCard, PlanMemberRow } from '../_lib/today'

// The pieces of the Today sheet: an error card with Retry, each member's top move, the family rings, the indoor card.

/** A failed load: what went wrong and a Retry that reloads the page. */
export function RetryAlert({ title, detail }: { title: string; detail?: string }) {
  const { t } = useLanguage()
  return (
    <div role="alert" className="rounded-[1.6rem] border border-amber-300 bg-amber-50 p-5 text-amber-950">
      <h1 className="text-xl font-extrabold">{title}</h1>
      {detail && <p className="mt-2 text-sm">{detail}</p>}
      <button
        type="button"
        onClick={() => location.reload()}
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-900 px-4 text-sm font-bold text-white"
      >
        <RefreshCw size={15} />
        {t('today.retry')}
      </button>
    </div>
  )
}

/** One card per member: their top move and its impact, linking to their Breath Budget. */
export function MemberMoves({ members }: { members: PlanMemberRow[] }) {
  return (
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
                <span className="text-xs font-extrabold text-ink/65 dark:text-white/55">{person.nickname}</span>
                <ArrowRight
                  size={15}
                  className="shrink-0 text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-clean-deep"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-0.5 block text-[15px] font-bold leading-snug">{best?.text ?? summary}</span>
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
  )
}

/** Each member's breath ring (cigarettes today) and what their top move saves; dashes when there is no air data. */
export function FamilyRings({ members, noAir }: { members: PlanMemberRow[]; noAir: boolean }) {
  const { t } = useLanguage()
  return (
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
  )
}

/** The indoor card: minutes to safe with the windows shut, and whether to ventilate now. */
export function IndoorLink({ indoor }: { indoor: ReturnType<typeof indoorCard> }) {
  const { t } = useLanguage()
  return (
    <Link href="/home" className="glass-soft flex items-center gap-3 rounded-2xl p-4 transition hover:border-clean/60">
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
  )
}
