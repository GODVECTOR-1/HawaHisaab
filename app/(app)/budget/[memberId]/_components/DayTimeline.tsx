'use client'
import { useState } from 'react'
import { bandDetails } from '@/lib/aqi'
import type { BlockResult } from '@/lib/core/dose'
import { useLanguage } from '@/lib/i18n'
import { clock, type DayBlock } from '../_lib/scenario'

/** The member's day as coloured blocks (air band per block); tapping one reads out its hours, kind and band. */
export function DayTimeline({ blocks }: { blocks: DayBlock[] }) {
  const { t } = useLanguage()
  // A changed What-If choice rebuilds every block, so a stale selection simply stops matching.
  const [selected, setSelected] = useState<BlockResult | null>(null)
  const shown = selected && blocks.find(d => d.result === selected)
  const describe = (d: DayBlock) =>
    `${clock(d.start)}–${clock(d.end)} · ${t(`budget.blocks.${d.kind}`)} · ${t(`bands.${d.band}`)}`
  return (
    <div className="mt-6 text-left">
      <h2 className="text-sm font-extrabold">{t('budget.yourDay')}</h2>
      <div
        className="mt-2 flex h-12 overflow-hidden rounded-2xl ring-1 ring-ink/10 dark:ring-white/10"
        role="group"
        aria-label={t('budget.yourDay')}
      >
        {blocks.map(d => (
          <button
            key={`${d.kind}-${d.start}`}
            type="button"
            aria-pressed={selected === d.result}
            onClick={() => setSelected(selected === d.result ? null : d.result)}
            title={describe(d)}
            aria-label={describe(d)}
            className="relative min-w-6 border-r border-paper/60 transition-opacity last:border-0 hover:opacity-90 aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-ink"
            style={{ flexGrow: d.end - d.start, flexBasis: 0, backgroundColor: bandDetails[d.band].fill }}
          >
            {d.end - d.start >= 3 && (
              <span
                className="absolute inset-0 grid place-items-center truncate px-1 text-[10px] font-extrabold"
                style={{ color: bandDetails[d.band].foreground }}
              >
                {t(`budget.blocks.${d.kind}`)}
              </span>
            )}
          </button>
        ))}
      </div>
      <div
        className="mt-1 flex justify-between text-[10px] font-bold text-ink/65 dark:text-white/50"
        aria-hidden="true"
      >
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
      <p className="mt-2 min-h-5 text-sm" aria-live="polite">
        {shown ? describe(shown) : <span className="text-ink/65 dark:text-white/50">{t('budget.tapBlock')}</span>}
      </p>
    </div>
  )
}
