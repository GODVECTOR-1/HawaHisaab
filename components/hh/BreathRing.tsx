'use client'

import { EstimateSheet } from './EstimateSheet'
import { useLanguage } from '@/lib/i18n'

/** `interactive={false}` renders the ring alone, for use inside a link (no nested button). */
export function BreathRing({
  value,
  mode,
  max,
  label,
  avatar,
  size = 156,
  interactive = true,
}: {
  value: number | null
  mode: 'cigarettes' | 'who'
  max: number
  label: string
  avatar?: string
  size?: number
  interactive?: boolean
}) {
  const { t } = useLanguage()
  const radius = 44
  const circumference = 2 * Math.PI * radius
  const progress = value === null ? 0 : Math.min(1, Math.max(0, value / max))
  const text = value === null ? '—' : value.toFixed(1)
  const ring = (
    <span
      className="breathing-ring relative grid place-items-center"
      style={{ width: size, height: size, animation: 'breathe 8s ease-in-out infinite' }}
    >
      <svg width={size} height={size} viewBox="0 0 100 100" className="-rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeOpacity=".09" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--color-clean-deep)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - progress)}
          style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
      </svg>
      <span className="absolute flex flex-col items-center">
        <span className={`${size >= 180 ? 'text-5xl' : 'text-2xl'} font-extrabold tabular-nums`}>{text}</span>
        <span className="max-w-24 text-[10px] font-semibold leading-tight">
          {mode === 'who' ? t('common.who') : t('common.cigarettesToday')}
        </span>
      </span>
    </span>
  )
  if (!interactive) return ring
  return (
    <EstimateSheet
      trigger={
        <span className="flex min-h-11 flex-col items-center gap-2 rounded-card p-3 text-center hover:bg-clean/10">
          {ring}
          <span className="text-xs font-bold text-ink/65 dark:text-white/60">
            {avatar ? `${avatar} · ` : ''}
            {label} · {t('common.estimate')}
          </span>
        </span>
      }
    />
  )
}
