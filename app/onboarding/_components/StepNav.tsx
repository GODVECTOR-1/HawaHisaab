'use client'
import Link from 'next/link'
import type { Dispatch } from 'react'
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
import { named } from '../_lib/household'
import type { Action, State } from '../_lib/state'

const footerClass = 'mt-8 flex items-center justify-between gap-3 border-t border-ink/10 pt-5'
const saveClass =
  'inline-flex min-h-12 items-center gap-2 rounded-full bg-clean-deep px-6 font-extrabold text-white dark:text-night disabled:opacity-60'

/** "Step n of 3" and three dots. */
export function StepProgress({ step }: { step: number }) {
  const { t } = useLanguage()
  return (
    <div className="flex items-center justify-between">
      <p className="text-sm font-extrabold">{t('onboarding.stepLabel', { step: step + 1 })}</p>
      <div
        className="flex gap-2"
        role="progressbar"
        aria-label={t('onboarding.progress')}
        aria-valuemin={1}
        aria-valuemax={3}
        aria-valuenow={step + 1}
      >
        {[0, 1, 2].map(dot => (
          <span key={dot} className={`size-2.5 rounded-full ${step >= dot ? 'bg-clean-deep' : 'bg-ink/15'}`} />
        ))}
      </div>
    </div>
  )
}

/** Back / Next through the steps (Next needs a place, then one named member), Finish on the last step. */
export function WizardFooter({
  state,
  dispatch,
  onFinish,
}: {
  state: State
  dispatch: Dispatch<Action>
  onFinish: () => void
}) {
  const { t } = useLanguage()
  const next = () => {
    if (state.step === 0 && !state.draft.placeLabel)
      return dispatch({ type: 'locationMessage', message: t('onboarding.chooseLocation') })
    if (state.step === 1 && !named(state.draft).members.length)
      return dispatch({ type: 'error', error: t('onboarding.addNamedMember') })
    dispatch({ type: 'step', step: state.step + 1 })
  }
  return (
    <div className={footerClass}>
      <button
        type="button"
        disabled={state.step === 0}
        onClick={() => dispatch({ type: 'step', step: state.step - 1 })}
        className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-bold disabled:opacity-40"
      >
        <ArrowLeft size={17} />
        {t('onboarding.back')}
      </button>
      {state.step < 2 ? (
        <button
          type="button"
          onClick={next}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-ink px-6 font-extrabold text-paper"
        >
          {t('onboarding.next')}
          <ArrowRight size={17} />
        </button>
      ) : (
        <button type="button" onClick={onFinish} disabled={state.busy} className={saveClass}>
          {state.busy ? <LoaderCircle className="animate-spin" size={17} /> : <Check size={17} />}
          {t('onboarding.finish')}
        </button>
      )}
    </div>
  )
}

/** Editing one step from Settings: Back to Settings, or Save changes. */
export function EditFooter({ busy, ready, onSave }: { busy: boolean; ready: boolean; onSave: () => void }) {
  const { t } = useLanguage()
  return (
    <div className={footerClass}>
      <Link href="/settings" className="inline-flex min-h-12 items-center gap-2 rounded-full px-4 font-bold">
        <ArrowLeft size={17} />
        {t('onboarding.back')}
      </Link>
      <button type="button" onClick={onSave} disabled={busy || !ready} className={saveClass}>
        {busy ? <LoaderCircle className="animate-spin" size={17} /> : <Check size={17} />}
        {t('onboarding.saveChanges')}
      </button>
    </div>
  )
}
