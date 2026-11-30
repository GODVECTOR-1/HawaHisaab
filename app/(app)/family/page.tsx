'use client'
import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { Tabs } from '@base-ui/react/tabs'
import { ArrowRight, ChevronDown, CircleCheck, CircleX, Clock, FlaskConical, House } from 'lucide-react'
import { ImpactChip, PlanStatusChip } from '@/components/hh'
import { memberOf, useAppData } from '@/lib/app-data'
import { formatClock, slotOf } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'
import { timeLabel } from '@/lib/ui-format'

type Slot = 'morning' | 'afternoon' | 'evening'
const slots: Slot[] = ['morning', 'afternoon', 'evening']
const slotNow = (): Slot => slotOf(new Date()) // IST, whatever the phone's time zone
const noSubscribe = () => () => {}

export default function FamilyPage() {
  const { t, lang } = useLanguage()
  const { household, plan: planResponse, planPending, retryPlan } = useAppData()
  const memberById = (id: string) => memberOf(household, id)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  // The clock is read on the client only (null while server-rendering): the server renders in UTC, the phone is in IST.
  const current = useSyncExternalStore(noSubscribe, slotNow, () => null)
  if (!planResponse)
    return (
      <div className="mx-auto max-w-5xl space-y-4 pt-2" role="status" aria-label={t('today.writing', { names: '' })}>
        <div className="h-24 animate-pulse rounded-3xl bg-ink/10" />
        <div className="h-64 animate-pulse rounded-3xl bg-ink/10" />
      </div>
    )
  return (
    <div className="mx-auto max-w-5xl space-y-6 pt-2">
      <header className="sky-text">
        <h1 className="text-3xl font-extrabold tracking-tight">{t('family.title')}</h1>
        <p className="mt-2 max-w-2xl text-sm text-ink/65 dark:text-white/65">{planResponse.headline}</p>
        <div className="mt-3">
          <PlanStatusChip
            generatedBy={planResponse.cached ? 'cache' : planResponse.generatedBy === 'gemini' ? 'ai' : 'rules'}
            fallbackReason={planResponse.fallbackReason}
            aiAvailable={planResponse.aiAvailable}
            generatedAt={timeLabel(planResponse.generatedAt, lang)}
            aqiAtGeneration={planResponse.air.aqi}
            pending={planPending}
            onRetry={retryPlan}
          />
        </div>
      </header>

      <Tabs.Root defaultValue={planResponse.members[0]?.memberId}>
        <Tabs.List aria-label={t('family.members')} className="flex gap-2 overflow-x-auto p-1">
          {planResponse.members.map(({ memberId }) => {
            const person = memberById(memberId)
            if (!person) return null
            return (
              <Tabs.Tab
                key={memberId}
                value={memberId}
                className="glass-soft inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-extrabold transition-colors hover:border-clean/60 data-[active]:border-ink data-[active]:bg-ink! data-[active]:text-paper dark:data-[active]:bg-paper! dark:data-[active]:text-ink"
              >
                <span className="text-lg" aria-hidden="true">
                  {person.avatar}
                </span>
                {person.nickname}
              </Tabs.Tab>
            )
          })}
        </Tabs.List>

        {planResponse.members.map(member => {
          const person = memberById(member.memberId)
          if (!person) return null
          return (
            <Tabs.Panel key={member.memberId} value={member.memberId} className="mt-5 focus-visible:outline-none">
              <div className="glass flex flex-col gap-4 rounded-3xl p-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-clean-deep">{person.nickname}</p>
                  <p className="mt-1 text-lg font-bold leading-snug">{member.summary}</p>
                </div>
                <Link
                  href={`/budget/${member.memberId}`}
                  className="glass-soft inline-flex min-h-11 shrink-0 items-center gap-2 self-start rounded-full px-4 text-sm font-extrabold transition hover:shadow"
                >
                  {t('today.budgetLink', { name: person.nickname })}
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-4 grid gap-3 lg:grid-cols-3">
                {slots.map(slot => {
                  const items = member.slots.find(s => s.slot === slot)?.items ?? []
                  const key = member.memberId + slot
                  const expanded = toggled[key] ?? items.length > 0
                  return (
                    <section key={slot} className="glass rounded-3xl">
                      <h2>
                        <button
                          type="button"
                          aria-expanded={expanded}
                          onClick={() => setToggled(current => ({ ...current, [key]: !expanded }))}
                          className="flex min-h-14 w-full items-center justify-between gap-2 px-5 text-left lg:pointer-events-none"
                        >
                          <span className="font-extrabold">
                            {t(`today.${slot}`)}
                            {slot === current && (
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
                        {items.map((item, index) => {
                          const Icon = item.kind === 'do' ? CircleCheck : CircleX
                          return (
                            <li
                              key={item.actionId}
                              className="rise-in rounded-2xl bg-ink/[.03] p-4 dark:bg-white/5"
                              style={{ animationDelay: `${index * 70}ms` }}
                            >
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
                                    <ChevronDown
                                      size={14}
                                      aria-hidden="true"
                                      className="transition group-open:rotate-180"
                                    />
                                  </summary>
                                  <p className="pb-2 text-[13px] leading-5 text-ink/65 dark:text-white/60">
                                    {item.why}
                                  </p>
                                </details>
                                <Link
                                  href={`/budget/${member.memberId}?preset=${item.actionId}`}
                                  className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-extrabold underline-offset-4 hover:underline"
                                >
                                  <FlaskConical size={15} aria-hidden="true" />
                                  {t('family.tryIt')}
                                </Link>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    </section>
                  )
                })}
              </div>
            </Tabs.Panel>
          )
        })}
      </Tabs.Root>

      <section className="sky-text">
        <h2 className="flex items-center gap-2 text-xl font-extrabold">
          <House size={19} aria-hidden="true" />
          {t('family.wholeHome')}
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {planResponse.household.map(item => (
            <li key={item.actionId} className="glass rounded-3xl p-4">
              <p className="font-bold leading-snug">{item.text}</p>
              <p className="mt-1 text-sm text-ink/65 dark:text-white/65">{item.why}</p>
              <div className="mt-3">
                <ImpactChip impact={item.impact} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
