'use client'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ArrowLeft, Check } from 'lucide-react'
import { BreathRing, ImpactChip } from '@/components/hh'
import { type Member, type Room } from '@/lib/app-data'
import { baseScenario, evaluate, impactBetween, type ActionContext } from '@/lib/core/actions'
import { roundCig, roundUg } from '@/lib/core/dose'
import { modeSwitchCo2, NO_CO2 } from '@/lib/core/emissions'
import { hourIst } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'
import { supabase } from '@/lib/supabase/client'
import { useTween } from '@/lib/useTween'
import { DayTimeline } from './DayTimeline'
import { WhatIfChoices } from './WhatIfChoices'
import { commutes, dayBlocks, preset, saveHabits, savedHabits, scenarioOf, type Choices } from '../_lib/scenario'

/** The What-If panel: switch commute, mask, purifier and window choices and watch the day budget change. */
export function WhatIf({
  member,
  rooms,
  today,
  presetId,
  onSaved,
}: {
  member: Member
  rooms: Room[]
  today: number[]
  presetId: string | null
  onSaved: () => void
}) {
  const { t } = useLanguage()
  const context = useMemo<ActionContext>(() => ({ hourlyOutdoorPm25: today, fromHour: hourIst(new Date()) }), [today])
  const [choices, setChoices] = useState<Choices>(() =>
    preset(
      presetId,
      {
        mode: member.commuteMode,
        moveOutdoor: false,
        n95: false,
        purifiers: {},
        windowsClosed: false,
        ...savedHabits(member.id),
      },
      rooms,
    ),
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  // "Saved" holds only for the exact choices that were saved; any change makes a new object.
  const [savedChoices, setSavedChoices] = useState<Choices | null>(null)
  const saved = savedChoices === choices
  const base = useMemo(() => evaluate(baseScenario(member), rooms, context), [member, rooms, context])
  const next = useMemo(
    () => evaluate(scenarioOf(member, choices, rooms, context), rooms, context),
    [member, choices, rooms, context],
  )
  const co2 = commutes(member) && choices.mode !== member.commuteMode ? modeSwitchCo2(member, choices.mode) : NO_CO2
  const impact = impactBetween(base, next, co2)
  const deltaPct = impact.deltaPct ?? 0
  const baseCig = roundCig(base.cigarettes)
  const cig = roundCig(next.cigarettes)
  const shownCig = useTween(cig)
  const improvement = Math.min(1, Math.max(0, -deltaPct / 30))
  const set = (patch: Partial<Choices>) => setChoices(current => ({ ...current, ...patch }))
  // Apply to my routine (PRD F5): the routine fields go to the member row (RLS); the habits stay in this browser.
  const apply = async () => {
    const routine = scenarioOf(member, choices, rooms, context).member
    setSaving(true)
    setSaveError(false)
    const { error } = await supabase()
      .from('members')
      .update({ commute_mode: routine.commuteMode, activity_start: routine.activityStart })
      .eq('id', member.id)
    setSaving(false)
    if (error) return setSaveError(true)
    saveHabits(member.id, choices)
    setSavedChoices(choices)
    onSaved()
  }

  return (
    <div className="relative isolate">
      {/* The page background is the drifting budget blend (AppShell); better What-If choices lighten it, as the sky used to. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-white transition-opacity duration-1000 dark:bg-black"
        style={{ opacity: improvement * 0.3 }}
      />
      <div className="relative z-10 mx-auto max-w-5xl space-y-5 pb-28 pt-2 lg:pb-24">
        <Link
          href="/family"
          className="glass-soft inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-bold"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          {t('onboarding.back')}
        </Link>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] lg:items-start">
          <section className="glass rounded-3xl p-6 text-center lg:sticky lg:top-4">
            <span className="text-4xl" aria-hidden="true">
              {member.avatar}
            </span>
            <h1 className="mt-2 text-2xl font-extrabold">{t('budget.title', { name: member.nickname })}</h1>
            <div className="mt-2 flex justify-center">
              <BreathRing value={cig} mode="cigarettes" max={4} label={t('today.cigarettes')} size={200} />
            </div>
            <p className="text-sm font-semibold text-ink/70 dark:text-white/70">
              {t('budget.inhaled', { value: roundUg(next.inhaledUg).toLocaleString('en-IN') })}
            </p>

            <DayTimeline blocks={dayBlocks(next.perBlock)} />
          </section>

          <WhatIfChoices member={member} rooms={rooms} choices={choices} set={set} />
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(4.4rem+max(1.25rem,env(safe-area-inset-bottom)))] z-20 px-3 lg:bottom-4">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-3 rounded-3xl bg-ink p-3 pl-5 text-paper shadow-2xl dark:bg-paper dark:text-ink">
          <p className="min-w-0 flex-1 text-sm font-bold" aria-hidden="true">
            {t('budget.today')}{' '}
            <span className="tabular-nums">
              {baseCig.toFixed(1)} → <span className="text-lg font-extrabold">{shownCig.toFixed(1)}</span>
            </span>{' '}
            {t('common.cigaretteUnit')}{' '}
            <span className={deltaPct < 0 ? 'text-breath dark:text-good-delta' : ''}>
              ({deltaPct === 0 ? '' : deltaPct < 0 ? '−' : '+'}
              {Math.abs(deltaPct)}%)
            </span>
          </p>
          <p className="sr-only" aria-live="polite">
            {t('budget.resultSr', { from: baseCig.toFixed(1), to: cig.toFixed(1), pct: Math.abs(deltaPct) })}
          </p>
          {impact.co2Mode !== 'none' && (
            <span className="hidden sm:block">
              <ImpactChip impact={{ ...impact, exposureQuantified: false, deltaCig: null }} co2Only />
            </span>
          )}
          {saveError && (
            <span role="alert" className="text-xs font-bold">
              {t('budget.saveError')}
            </span>
          )}
          <button
            type="button"
            onClick={() => void apply()}
            disabled={deltaPct === 0 || saved || saving}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-clean px-4 text-sm font-extrabold text-ink transition hover:brightness-105 disabled:opacity-50"
          >
            {saved ? (
              <>
                <Check size={16} aria-hidden="true" />
                {t('budget.saved')}
              </>
            ) : (
              t('budget.apply')
            )}
          </button>
          <p className="sr-only" role="status">
            {saved ? t('budget.savedSr', { name: member.nickname }) : ''}
          </p>
        </div>
      </div>
    </div>
  )
}
