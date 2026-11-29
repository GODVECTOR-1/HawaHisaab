'use client'

import { useEffect, useRef, useState } from 'react'
import { MapPin, X } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'

export type SourceKind = 'cpcb_station' | 'model_estimate'

type SourceBadgeProps = {
  kind: SourceKind
  name: string
  distanceKm?: number | null
  observedAt?: string
  stale?: boolean
}

export function SourceBadge({ kind, name, distanceKm, observedAt, stale }: SourceBadgeProps) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const isModel = kind === 'model_estimate'
  const stationText = distanceKm == null
    ? t('common.sourceStationNoDistance', { name, time: observedAt ?? '' })
    : t('common.sourceStation', { name, distance: distanceKm, time: observedAt ?? '' })

  useEffect(() => {
    const dialog = dialogRef.current
    if (open && dialog && !dialog.open) dialog.showModal()
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-ink/10 bg-paper/30 px-3 text-left text-xs font-semibold text-ink backdrop-blur-sm hover:bg-paper/50 dark:border-white/20 dark:bg-night/30 dark:text-white"
        aria-haspopup="dialog"
      >
        <MapPin size={14} aria-hidden="true" />
        <span className="truncate">
          {isModel
            ? t('common.modelBadge')
            : stationText}
        </span>
      </button>

      {stale && (
        <span className="inline-flex min-h-8 items-center rounded-full bg-amber-100 px-2.5 text-xs font-bold text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          {t('common.staleHours')}
        </span>
      )}

      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- backdrop click is a mouse shortcut; Esc closes the dialog natively */}
      <dialog
        ref={dialogRef}
        aria-labelledby="source-dialog-title"
        aria-describedby="source-dialog-description"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close()
        }}
        className="fixed inset-x-0 bottom-0 m-0 mt-auto w-full max-w-none rounded-t-[var(--radius-sheet)] border-0 bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/45 dark:bg-night dark:text-white sm:inset-0 sm:m-auto sm:max-w-md sm:rounded-[var(--radius-sheet)]"
      >
        <section className="p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-4">
            <h2 id="source-dialog-title" className="text-lg font-extrabold">
              {t('common.sourceInfo')}
            </h2>
            <button
              type="button"
              aria-label={t('common.close')}
              className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-black/5 focus-visible:outline focus-visible:outline-2 dark:hover:bg-white/10"
              onClick={() => dialogRef.current?.close()}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <p id="source-dialog-description" className="mt-4 leading-7 text-ink/75 dark:text-white/75">
            {t('common.sourceExplanation')}
          </p>
          <span className="mt-4 inline-block text-sm font-bold">
            {isModel ? t('common.modelEstimate') : t('common.cpcbstation')}
          </span>
        </section>
      </dialog>
    </>
  )
}
