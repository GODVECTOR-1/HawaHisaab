'use client'
import Link from 'next/link'
import { ChevronDown, CircleCheck, CircleX, Clock, FlaskConical } from 'lucide-react'
import { ImpactChip } from '@/components/hh'
import type { PlanItem } from '@/lib/core/schemas'
import { formatClock } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'

export type Slot = 'morning' | 'afternoon' | 'evening'

/** One part of a member's day: a header that folds on phones (always open on desktop) and its do / avoid items. */
export function SlotCard({
  slot,
  items,
  memberId,
  isNow,
  expanded,
  onToggle,
}: {
  slot: Slot
  items: PlanItem[]
  memberId: string
  isNow: boolean
  expanded: boolean
  onToggle: () => void
}) {
  const { t } = useLanguage()
  return (
    <section className="glass rounded-3xl">
      <h2>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggle}
          className="flex min-h-14 w-full items-center justify-between gap-2 px-5 text-left lg:pointer-events-none"
        >
          <span className="font-extrabold">
            {t(`today.${slot}`)}
            {isNow && (
              <span className="ml-2 rounded-full bg-breath px-2 py-0.5 text-[11px] font-extrabold text-night">
                {t('common.now')}
              </span>
            )}
          </span>
          <span className="flex items-center gap-2 text-xs font-bold text-ink/65 dark:text-white/50">
            {items.length === 1 ? t('family.countOne') : t('family.count', { count: items.length })}
            <ChevronDown
              size={16}
              aria-hidden="true"
              className={`transition lg:hidden ${expanded ? 'rotate-180' : ''}`}
            />
          </span>
        </button>
      </h2>
      <ul className={`space-y-3 px-4 pb-4 ${expanded ? 'block' : 'hidden lg:block'}`}>
        {items.length === 0 && (
          <li className="rounded-2xl bg-ink/[.03] p-3 text-sm text-ink/65 dark:bg-white/5 dark:text-white/55">
            {t('family.nothing')}
          </li>
        )}
        {items.map((item, index) => (
          <PlanItemCard key={item.actionId} item={item} memberId={memberId} index={index} />
        ))}
      </ul>
    </section>
  )
}

/** A do / avoid move: when, its impact, a folded "why", and "Try it" in the member's What-If. */
function PlanItemCard({ item, memberId, index }: { item: PlanItem; memberId: string; index: number }) {
  const { t, lang } = useLanguage()
  const Icon = item.kind === 'do' ? CircleCheck : CircleX
  return (
    <li className="rise-in rounded-2xl bg-ink/[.03] p-4 dark:bg-white/5" style={{ animationDelay: `${index * 70}ms` }}>
      <p
        className={`inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide ${item.kind === 'do' ? 'text-good-delta' : 'text-ember'}`}
      >
        <Icon size={15} aria-hidden="true" />
        {t(`family.${item.kind}`)}
      </p>
      <p className="mt-1 font-bold leading-snug">{item.text}</p>
      {item.when && (
        <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-paper px-2.5 py-1 text-xs font-bold dark:bg-night">
          <Clock size={12} aria-hidden="true" />
          {formatClock(item.when.start, lang)}–{formatClock(item.when.end, lang)}
        </p>
      )}
      <div className="mt-2">
        <ImpactChip impact={item.impact} />
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-x-3 border-t border-ink/5 pt-1 dark:border-white/5">
        <details className="group min-w-0 flex-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-bold text-clean-deep">
            {t('family.why')}
            <ChevronDown size={14} aria-hidden="true" className="transition group-open:rotate-180" />
          </summary>
          <p className="pb-2 text-[13px] leading-5 text-ink/65 dark:text-white/60">{item.why}</p>
        </details>
        <Link
          href={`/budget/${memberId}?preset=${item.actionId}`}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-extrabold underline-offset-4 hover:underline"
        >
          <FlaskConical size={15} aria-hidden="true" />
          {t('family.tryIt')}
        </Link>
      </div>
    </li>
  )
}
