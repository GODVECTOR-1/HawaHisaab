'use client'
import { notFound, useParams, useSearchParams } from 'next/navigation'
import { memberOf, useAppData } from '@/lib/app-data'
import { useLanguage } from '@/lib/i18n'
import { WhatIf } from './_components/WhatIf'

// The What-If runs lib/core in the browser (API.md, client-side only): the same day model and air series the plan's
// impacts came from, so a switch here moves the numbers the way the plan's chips said it would.

export default function BudgetPage() {
  const { t } = useLanguage()
  const { memberId } = useParams<{ memberId: string }>()
  const presetId = useSearchParams().get('preset')
  const { household, air, reloadHousehold } = useAppData()
  if (!household || !air)
    return (
      <div className="mx-auto max-w-5xl space-y-4 pt-2" role="status" aria-label={t('today.loadingAir')}>
        <div className="h-96 animate-pulse rounded-3xl bg-ink/10" />
      </div>
    )
  const member = memberOf(household, memberId)
  if (!member) notFound()
  if (!air.today)
    return (
      <div role="alert" className="mx-auto max-w-3xl rounded-3xl bg-amber-50 p-5 text-amber-950">
        {t('today.noAir')}
      </div>
    )
  return (
    <WhatIf
      key={member.id}
      member={member}
      rooms={household.rooms}
      today={air.today}
      presetId={presetId}
      onSaved={reloadHousehold}
    />
  )
}
