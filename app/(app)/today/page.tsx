'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { EstimateSheet, HourStrip, Section, SurfaceSheet } from '@/components/hh'
import { useAppData } from '@/lib/app-data'
import { formatClock } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'
import { FamilyRings, IndoorLink } from './_components/TodayCards'
import { AirPanel, MovesSection } from './_components/TodayPanels'
import { hourStrip, indoorCard, planMembers } from './_lib/today'

export default function TodayPage() {
  const { t, lang } = useLanguage()
  const { household, air, airError, plan, planError } = useAppData()
  const members = planMembers(plan, household)
  const indoor = household && air?.today ? indoorCard(household, air.today) : null
  const { points, windows } = hourStrip(air)
  const firstWindow = air?.cleanWindows[0]
  const noAir = !air && Boolean(airError)

  return (
    <div className="relative isolate">
      <div className="relative z-10 grid grid-cols-1 gap-6 pt-2 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,.9fr)] lg:items-start">
        <section className={noAir ? 'min-w-0 lg:col-span-2' : 'min-w-0 lg:sticky lg:top-4'}>
          <AirPanel noAir={noAir} />
        </section>

        <SurfaceSheet className="min-w-0 lg:rounded-[var(--radius-sheet)]">
          <div className="divide-y divide-ink/5 dark:divide-white/5">
            <MovesSection members={members} />

            {!plan && household && !planError && (
              <Section title={t('today.familyRings')}>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4" aria-hidden="true">
                  {household.members.map(m => (
                    <li key={m.id} className="h-[236px] animate-pulse rounded-2xl bg-ink/[.03] dark:bg-white/5" />
                  ))}
                </ul>
              </Section>
            )}
            {members.length > 0 && (
              <Section title={t('today.familyRings')}>
                <FamilyRings members={members} noAir={noAir} />
              </Section>
            )}

            {points.length > 0 && (
              <Section title={t('sections.hourly')}>
                <div className="rounded-2xl bg-ink/[.03] p-3 dark:bg-white/5">
                  <HourStrip
                    points={points}
                    windows={windows}
                    now={0}
                    range={
                      firstWindow
                        ? `${formatClock(firstWindow.start, lang)}–${formatClock(firstWindow.end, lang)}`
                        : undefined
                    }
                  />
                </div>
              </Section>
            )}

            <div className="space-y-3 py-6">
              {indoor && <IndoorLink indoor={indoor} />}
              <Link
                href="/family"
                className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-extrabold text-paper transition hover:opacity-90"
              >
                {t('today.fullPlan')}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <footer className="flex flex-wrap items-center gap-2 pt-4 text-xs text-ink/65 dark:text-white/55">
              <span>{t('today.disclaimer')}</span>
              <EstimateSheet />
            </footer>
          </div>
        </SurfaceSheet>
      </div>
    </div>
  )
}
