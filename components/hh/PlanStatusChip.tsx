'use client'
import { Info, RotateCw } from 'lucide-react'
import { canRetry as retryable, type FallbackReason } from '@/lib/core/schemas'
import { useLanguage } from '@/lib/i18n'
type Reason = FallbackReason | null
// Retry with AI shows only when canRetry(reason, aiAvailable) (AI.md fallback table); disabled while pending; the caller re-asks with force: true.
export function PlanStatusChip({
  generatedBy,
  fallbackReason,
  aiAvailable,
  generatedAt,
  aqiAtGeneration,
  pending,
  onRetry,
}: {
  generatedBy: 'rules' | 'ai' | 'cache'
  fallbackReason: Reason
  aiAvailable: boolean
  generatedAt?: string
  aqiAtGeneration?: number | null
  pending: boolean
  onRetry?: () => void
}) {
  const { t } = useLanguage()
  if (generatedBy === 'cache')
    return (
      <span className="inline-flex min-h-11 items-center gap-2 rounded-full bg-black/5 px-3 text-xs font-bold dark:bg-white/10">
        <Info size={14} />
        {t('common.planWritten', { time: generatedAt ?? '', aqi: aqiAtGeneration ?? '—' })}
      </span>
    )
  if (generatedBy === 'ai')
    return (
      <span className="inline-flex min-h-11 items-center rounded-full bg-clean/15 px-3 text-xs font-bold">
        {t('common.aiPlan')}
      </span>
    )
  const canRetry = retryable(fallbackReason, aiAvailable) && Boolean(onRetry)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        title={fallbackReason ? t('common.fallbackReason') : undefined}
        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-black/5 px-3 text-xs font-bold dark:bg-white/10"
      >
        <Info size={14} />
        {['limit', 'cap', 'upstream_busy'].includes(fallbackReason ?? '') ? t('common.aiBusy') : t('common.quickPlan')}
      </span>
      {canRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={pending}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-clean/15 px-3 text-xs font-bold text-clean-deep disabled:opacity-50 dark:text-clean"
        >
          <RotateCw size={14} className={pending ? 'animate-spin' : ''} />
          {t('common.retry')}
        </button>
      )}
    </div>
  )
}
