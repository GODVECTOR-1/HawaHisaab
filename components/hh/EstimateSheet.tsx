'use client'
import { useEffect, useRef, useState } from 'react'
import { Calculator, X } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
export function EstimateSheet({ trigger, triggerLabel }: { trigger?: React.ReactNode; triggerLabel?: string }) {
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const dialog = dialogRef.current
    if (open && dialog && !dialog.open) {
      dialog.showModal()
      closeRef.current?.focus()
    }
  }, [open])
  return (
    <>
      <button
        type="button"
        aria-label={triggerLabel}
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold text-clean-deep hover:bg-clean/15 focus-visible:outline-clean-deep dark:text-clean"
      >
        {trigger ?? (
          <>
            <Calculator size={16} />
            {t('common.learn')}
          </>
        )}
      </button>
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- backdrop click is a mouse shortcut; Esc closes the dialog natively */}
      <dialog
        ref={dialogRef}
        aria-modal="true"
        aria-labelledby="estimate-title"
        aria-describedby="estimate-description"
        onClose={() => setOpen(false)}
        onClick={event => {
          if (event.target === event.currentTarget) dialogRef.current?.close()
        }}
        className="fixed inset-x-0 bottom-0 m-0 w-full max-w-lg rounded-t-[var(--radius-sheet)] border-0 bg-paper p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-ink backdrop:bg-ink/40 dark:bg-night dark:text-white sm:inset-0 sm:m-auto sm:rounded-[var(--radius-sheet)]"
      >
        <div className="flex items-center justify-between">
          <h2 id="estimate-title" className="text-xl font-extrabold">
            {t('common.estimateTitle')}
          </h2>
          <button
            ref={closeRef}
            onClick={() => dialogRef.current?.close()}
            aria-label={t('common.close')}
            className="grid size-11 place-items-center rounded-full hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X size={18} />
          </button>
        </div>
        <div className="mt-5 grid gap-5">
          <section>
            <h3 className="text-sm font-extrabold">{t('common.formulaTitle')}</h3>
            <p id="estimate-description" className="mt-2 leading-7 text-ink/75 dark:text-white/75">
              {t('common.estimateBody')}
            </p>
            <p className="mt-3 rounded-2xl bg-clean/10 p-4 text-sm font-semibold leading-6">{t('common.formula')}</p>
          </section>
          <section>
            <h3 className="text-sm font-extrabold">{t('common.source')}</h3>
            <p className="mt-2 leading-7 text-ink/75 dark:text-white/75">{t('common.sourceMethod')}</p>
          </section>
        </div>
      </dialog>
    </>
  )
}
