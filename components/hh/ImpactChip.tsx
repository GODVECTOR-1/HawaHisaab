'use client'
import { Cigarette, Leaf } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
export type Impact = {
  deltaCig: number | null
  deltaPct: number | null
  deltaUg: number | null
  exposureQuantified: boolean
  co2Mode: 'number' | 'qualitative' | 'none'
  deltaCo2g: number | null
  co2Direction: 'lower' | 'higher' | null
}
const chip = 'inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-bold'
/** Exposure delta + CO₂ by co2Mode (PLAN A5). `co2Only` renders just the CO₂ part. */
export function ImpactChip({ impact, co2Only = false }: { impact: Impact; co2Only?: boolean }) {
  const { t } = useLanguage()
  const co2 =
    impact.co2Mode === 'number' && impact.deltaCo2g !== null
      ? `${impact.deltaCo2g < 0 ? '−' : '+'}${Math.abs(impact.deltaCo2g)} g CO₂`
      : impact.co2Mode === 'qualitative' && impact.co2Direction
        ? t(impact.co2Direction === 'lower' ? 'common.co2Lower' : 'common.co2Higher')
        : null
  const co2Chip = co2 && (
    <span className={`${chip} bg-black/5 dark:bg-white/10`}>
      <Leaf size={14} aria-hidden="true" />
      {co2}
    </span>
  )
  if (co2Only) return co2Chip || null
  if (!impact.exposureQuantified || impact.deltaCig === null || impact.deltaPct === null)
    return (
      <span className="flex flex-wrap items-center gap-2">
        <span className={`${chip} bg-black/5 font-semibold text-ink/65 dark:bg-white/10 dark:text-white/60`}>
          {t('common.notQuantified')}
        </span>
        {co2Chip}
      </span>
    )
  const good = impact.deltaCig <= 0
  const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(1)}`
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span
        className={`${chip} font-extrabold ${good ? 'bg-good-delta/10 text-good-delta' : 'bg-ember/15 text-ember'}`}
      >
        <Cigarette size={15} aria-hidden="true" />
        {signed(impact.deltaCig)} {t('common.cigaretteUnit')} · {impact.deltaPct < 0 ? '−' : '+'}
        {Math.abs(impact.deltaPct)}%
      </span>
      {co2Chip}
    </span>
  )
}
