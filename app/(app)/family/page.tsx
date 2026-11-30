'use client'
import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { Tabs } from '@base-ui/react/tabs'
import { ArrowRight, House } from 'lucide-react'
import { ImpactChip, PlanStatusChip } from '@/components/hh'
import { memberOf, useAppData } from '@/lib/app-data'
import { slotOf } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'
import { timeLabel } from '@/lib/ui-format'
import { SlotCard, type Slot } from './_components/SlotCard'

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
                    <SlotCard
                      key={slot}
                      slot={slot}
                      items={items}
                      memberId={member.memberId}
                      isNow={slot === current}
                      expanded={expanded}
                      onToggle={() => setToggled(open => ({ ...open, [key]: !expanded }))}
                    />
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
