'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useSearchParams } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { LangToggle } from '@/components/hh'
import { ThemeToggle } from '@/components/hh/ThemeToggle'
import { Watercolor } from '@/components/hh/Watercolor'
import { useLanguage } from '@/lib/i18n'

export default function WelcomePage() {
  const { t, lang } = useLanguage()
  const showDeletedToast = useSearchParams().get('toast') === 'data-deleted'
  return (
    <main id="main" className="relative isolate flex min-h-[100dvh] flex-col overflow-hidden text-ink dark:text-white">
      {/* Candy Sky watercolor; dimmed in dark mode (globals.css .welcome-sky) so light text stays readable. */}
      <Watercolor className="welcome-sky -z-10" />
      <header className="flex items-center justify-between gap-3 px-5 pb-3 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-10">
        <span className="inline-flex items-center gap-2.5 text-lg font-extrabold">
          <Image src="/logo.svg" alt="" width={40} height={40} className="size-10 rounded-[29%] shadow-md" />
          HawaHisaab
        </span>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          <LangToggle />
        </div>
      </header>
      {showDeletedToast && (
        <p
          role="status"
          className="mx-auto mt-3 w-fit rounded-full bg-emerald-100 px-5 py-3 text-sm font-bold text-emerald-950"
        >
          {t('settings.deletedToast')}
        </p>
      )}
      <section className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-5 py-12 sm:px-10">
        <div className="max-w-3xl">
          <h1 className="text-balance text-[2.6rem] font-extrabold leading-[1.04] tracking-[-.04em] sm:text-6xl lg:text-7xl">
            {lang === 'hi'
              ? 'आज की हवा आपके परिवार को कितनी महँगी पड़ रही है?'
              : "How much is today's air costing your family?"}
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-7 text-ink/80 dark:text-white/85">{t('welcome.subline')}</p>
          <div className="mt-9 flex flex-col items-start gap-3">
            <Link
              href="/onboarding"
              className="inline-flex min-h-14 items-center justify-center gap-3 rounded-full bg-ink px-7 text-base font-extrabold text-paper shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline-offset-4"
            >
              {t('welcome.start')}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <p className="text-sm font-semibold text-ink/80 dark:text-white/80">{t('welcome.privacy')}</p>
          </div>
        </div>
      </section>
      <footer className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 text-center text-xs font-semibold text-ink/80 dark:text-white/80 sm:px-10">
        {t('welcome.footer')}
      </footer>
    </main>
  )
}
