'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { AlertTriangle, ChevronRight, Globe, House, MapPin, Users } from 'lucide-react'
import { EstimateSheet, LangToggle } from '@/components/hh'
import { useAppData } from '@/lib/app-data'
import { deleteHousehold } from '@/lib/household-edit'
import { useLanguage } from '@/lib/i18n'

export default function SettingsPage() {
  const { t } = useLanguage()
  const router = useRouter()
  const { household } = useAppData()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // PRD F9: the household and everything under it (cascade); a second delete also succeeds. Then sign out → Welcome.
  const remove = async () => {
    if (!household) return
    setBusy(true)
    setError('')
    try {
      await deleteHousehold(household.id)
      router.replace('/?toast=data-deleted')
    } catch {
      setError(t('settings.deleteError'))
      setBusy(false)
    }
  }
  const rows = [
    { icon: Users, label: t('settings.editFamily'), href: '/onboarding?edit=family' },
    { icon: House, label: t('settings.editHome'), href: '/onboarding?edit=home' },
    { icon: MapPin, label: t('settings.location'), href: '/onboarding?edit=location' },
  ]
  return (
    <div className="mx-auto max-w-3xl space-y-7 pt-2">
      <header className="sky-text">
        <p className="text-xs font-extrabold uppercase tracking-widest text-ink/65">{t('settings.eyebrow')}</p>
        <h1 className="mt-1 text-3xl font-extrabold">{t('settings.title')}</h1>
      </header>
      <section className="glass rounded-3xl p-5">
        <div className="flex items-center gap-3">
          <Globe size={20} aria-hidden="true" />
          <div className="flex-1">
            <h2 className="font-extrabold">{t('settings.language')}</h2>
            <p className="text-sm text-ink/65">{t('settings.languageHelp')}</p>
          </div>
          <LangToggle />
        </div>
      </section>
      <section className="glass overflow-hidden rounded-3xl">
        <ul>
          {rows.map(({ icon: Icon, label, href }) => (
            <li key={href} className="border-b border-ink/10 last:border-0 dark:border-white/10">
              <Link
                href={href}
                className="flex min-h-16 items-center gap-3 px-5 transition-colors hover:bg-ink/[.03] dark:hover:bg-white/5"
              >
                <Icon size={19} aria-hidden="true" />
                <span className="flex-1 text-sm font-bold">{label}</span>
                {href.endsWith('location') && household?.placeLabel && (
                  <span className="truncate text-xs text-ink/65">{household.placeLabel}</span>
                )}
                <ChevronRight size={17} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex min-h-16 items-center gap-3 border-t border-ink/10 px-5 dark:border-white/10">
          <span className="flex-1 text-sm font-bold">{t('settings.estimate')}</span>
          <EstimateSheet />
          <ChevronRight size={17} aria-hidden="true" />
        </div>
        <Link
          href="/settings#sources"
          className="flex min-h-16 items-center gap-3 border-t border-ink/10 px-5 text-sm font-bold dark:border-white/10"
        >
          {t('settings.sources')}
          <ChevronRight size={17} aria-hidden="true" />
        </Link>
      </section>
      <section id="sources" className="glass rounded-3xl p-5">
        <h2 className="font-extrabold">{t('settings.sources')}</h2>
        <p className="mt-2 text-sm leading-6">{t('settings.sourcesBody')}</p>
      </section>
      <section className="rounded-3xl border border-rose-300 bg-rose-50 p-5 text-rose-950">
        <div className="flex items-center gap-2">
          <AlertTriangle size={19} aria-hidden="true" />
          <h2 className="font-extrabold">{t('settings.danger')}</h2>
        </div>
        <p className="mt-2 text-sm">{t('settings.deleteHelp')}</p>
        <button
          type="button"
          onClick={() => setConfirm(true)}
          disabled={!household}
          className="mt-4 min-h-11 rounded-full border border-rose-500 px-5 text-sm font-extrabold disabled:opacity-50"
        >
          {t('settings.delete')}
        </button>
      </section>
      {confirm && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-title"
            className="w-full max-w-md rounded-3xl bg-paper p-6 text-ink shadow-2xl dark:text-white"
          >
            <h2 id="delete-title" className="text-xl font-extrabold">
              {t('settings.confirmTitle')}
            </h2>
            <p className="mt-2 text-sm">{t('settings.confirmBody')}</p>
            {error && (
              <p role="alert" className="mt-3 rounded-xl bg-rose-100 p-3 text-sm text-rose-950">
                {error}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setConfirm(false)
                  setError('')
                }}
                className="min-h-11 rounded-full px-4 font-bold"
              >
                {t('common.close')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={remove}
                className="min-h-11 rounded-full bg-rose-700 px-5 font-extrabold text-white disabled:opacity-50"
              >
                {busy ? t('settings.deleting') : t('settings.confirmDelete')}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
