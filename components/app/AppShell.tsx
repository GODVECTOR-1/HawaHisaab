'use client'

import Link from 'next/link'
import dynamic from 'next/dynamic'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Activity, Bot, House, Settings, Share2, Users } from 'lucide-react'
import { LangToggle } from '@/components/hh'
import JellyRadio from '@/components/hh/JellyRadio'
import { ThemeToggle } from '@/components/hh/ThemeToggle'
import { useAppData } from '@/lib/app-data'
import { useLanguage } from '@/lib/i18n'
import { shareText } from '@/lib/ui-format'
// The WebGL sky loads after the page, in its own chunk (see SkyBackdrop).
const SkyBackdrop = dynamic(() => import('./SkyBackdrop'), { ssr: false })

const tabs = [
  { href: '/today', icon: Activity, key: 'today' },
  { href: '/family', icon: Users, key: 'family' },
  { href: '/home', icon: House, key: 'home' },
  { href: '/ask', icon: Bot, key: 'ask' },
]

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { t, lang } = useLanguage()
  const { household, air, plan } = useAppData()
  const [toast, setToast] = useState('')
  const [copyText, setCopyText] = useState<string | null>(null)
  // Budget belongs to Family; Settings is not a tab, so nothing is selected there.
  const current = pathname.startsWith('/budget') ? '/family' : tabs.some(tab => tab.href === pathname) ? pathname : ''
  useEffect(() => {
    tabs.forEach(tab => router.prefetch(tab.href))
  }, [router])
  // Text share (PRD F11): the share sheet; a cancel (AbortError) does nothing; else the clipboard + a toast; else a copy dialog.
  const share = async () => {
    const names = new Map(household?.members.map(m => [m.id, m.nickname]) ?? [])
    const text = shareText({ air, plan, names, lang, url: location.origin, t })
    if (navigator.share) {
      try {
        await navigator.share({ title: 'HawaHisaab', text })
        return
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(text)
      setToast(t('share.copied'))
      setTimeout(() => setToast(''), 3000)
    } catch {
      setCopyText(text)
    }
  }

  return (
    <div className="min-h-screen text-ink dark:text-white">
      {/* The live weather sky sits behind every app page; the glass cards read against it. */}
      {/* Budget pages get their own drifting gradient (globals.css .budget-blend); every other page shows the weather sky. */}
      {pathname.startsWith('/budget') ? (
        <div aria-hidden="true" className="budget-blend fixed inset-0 -z-10" />
      ) : (
        <Suspense fallback={null}>
          <SkyBackdrop />
        </Suspense>
      )}
      <header className="sky-text relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-7">
        <Link href="/today" className="flex min-w-0 items-center gap-2.5">
          <Image
            src="/logo.svg"
            alt="HawaHisaab"
            width={40}
            height={40}
            className="size-10 shrink-0 rounded-[29%] shadow-md"
          />
          <span className="hidden min-w-0 min-[420px]:block">
            <span className="block truncate text-[11px] font-extrabold uppercase tracking-[.14em] text-ink">
              {household?.placeLabel ?? ''}
            </span>
            <span className="block truncate text-sm font-extrabold">HawaHisaab</span>
          </span>
        </Link>
        <TabNav className="glass hidden rounded-full lg:block" current={current} />
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void share()}
            className="glass-soft inline-flex size-11 items-center justify-center gap-2 rounded-full text-sm font-bold sm:w-auto sm:px-3"
            aria-label={t('app.share')}
          >
            <Share2 size={16} aria-hidden="true" />
            <span className="hidden sm:inline">{t('app.share')}</span>
          </button>
          <ThemeToggle />
          <LangToggle />
          <Link
            href="/settings"
            aria-label={t('app.settings')}
            aria-current={pathname === '/settings' ? 'page' : undefined}
            className="glass-soft grid size-11 place-items-center rounded-full aria-[current=page]:ring-2 aria-[current=page]:ring-clean-deep"
          >
            <Settings size={18} aria-hidden="true" />
          </Link>
        </div>
      </header>
      {/* Pages read ?state= / ?preset= from the URL; a production build needs this boundary around them. */}
      <main id="main" className="mx-auto max-w-7xl px-4 pb-32 sm:px-7 lg:pb-10">
        <Suspense fallback={null}>{children}</Suspense>
      </main>
      {toast && (
        <p
          role="status"
          className="fixed inset-x-0 top-20 z-50 mx-auto w-fit rounded-full bg-ink px-5 py-3 text-sm font-bold text-paper shadow-lg"
        >
          {toast}
        </p>
      )}
      {copyText !== null && <CopyDialog text={copyText} onClose={() => setCopyText(null)} />}
      <TabNav
        className="glass safe-bottom fixed inset-x-0 bottom-0 z-30 flex justify-center rounded-t-[1.75rem] pt-1 lg:hidden"
        current={current}
      />
    </div>
  )
}

/** The four tabs (top bar on desktop, bottom bar on phones); `current` is the tab to show selected, or none. */
function TabNav({ className, current }: { className: string; current: string }) {
  const router = useRouter()
  const { t } = useLanguage()
  return (
    <nav aria-label={t('app.navigation')} className={className}>
      <JellyRadio
        items={tabs.map(({ href, icon: Icon, key }) => ({
          value: href,
          label: t(`app.${key}`),
          icon: <Icon size={16} />,
        }))}
        value={current}
        onChange={href => router.push(href)}
        size="nav"
        gap={3}
        radius={22}
        swell={0.12}
        barge={4}
        ariaLabel={t('app.pages')}
        chipColor="var(--nav-chip)"
        activeColor="var(--nav-active)"
        textColor="var(--nav-text)"
        activeTextColor="var(--nav-active-text)"
      />
    </nav>
  )
}

/** The share fallback when there is no share sheet and no clipboard: the text, selected on focus, to copy by hand. */
function CopyDialog({ text, onClose }: { text: string; onClose: () => void }) {
  const { t } = useLanguage()
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="copy-title"
        className="w-full max-w-md rounded-3xl bg-paper p-6 text-ink shadow-2xl dark:text-white"
      >
        <h2 id="copy-title" className="text-xl font-extrabold">
          {t('share.copyTitle')}
        </h2>
        <p className="mt-1 text-sm">{t('share.copyHelp')}</p>
        <textarea
          readOnly
          onFocus={e => e.currentTarget.select()}
          value={text}
          rows={8}
          aria-label={t('share.copyTitle')}
          className="mt-3 w-full rounded-xl border border-ink/15 bg-transparent p-3 text-sm"
        />
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className="min-h-11 rounded-full bg-ink px-5 font-bold text-paper">
            {t('common.close')}
          </button>
        </div>
      </section>
    </div>
  )
}
