'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Suspense, useEffect, type ReactNode } from 'react'
import { Activity, Bot, House, Settings, Share2, Users } from 'lucide-react'
import { LangToggle } from '@/components/hh'
import JellyRadio from '@/components/hh/JellyRadio'
import { ThemeToggle } from '@/components/hh/ThemeToggle'
import { useLanguage } from '@/lib/i18n'
import { SkyBackdrop } from './sky'

const tabs = [
  { href: '/today', icon: Activity, key: 'today' },
  { href: '/family', icon: Users, key: 'family' },
  { href: '/home', icon: House, key: 'home' },
  { href: '/ask', icon: Bot, key: 'ask' },
]

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const { t } = useLanguage()
  // Budget belongs to Family; Settings is not a tab, so nothing is selected there.
  const current = pathname.startsWith('/budget') ? '/family' : tabs.some(tab => tab.href === pathname) ? pathname : ''
  useEffect(() => { tabs.forEach(tab => router.prefetch(tab.href)) }, [router])
  const share = () => { if (navigator.share) void navigator.share({ title: 'HawaHisaab', url: location.href }); else void navigator.clipboard?.writeText(location.href) }

  const nav = (className: string) => <nav aria-label={t('app.navigation')} className={className}>
    <JellyRadio items={tabs.map(({ href, icon: Icon, key }) => ({ value: href, label: t(`app.${key}`), icon: <Icon size={16} /> }))} value={current} onChange={href => router.push(href)}
      size="nav" gap={3} radius={22} swell={0.12} barge={4} ariaLabel={t('app.pages')}
      chipColor="var(--nav-chip)" activeColor="var(--nav-active)" textColor="var(--nav-text)" activeTextColor="var(--nav-active-text)" />
  </nav>

  return <div className="min-h-screen text-ink dark:text-white">
    {/* The live weather sky sits behind every app page; the glass cards read against it. */}
    <Suspense fallback={null}><SkyBackdrop /></Suspense>
    <header className="sky-text relative z-20 mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-7">
      <Link href="/today" className="flex min-w-0 items-center gap-2.5" aria-label="HawaHisaab">
        <img src="/logo.svg" alt="" width={40} height={40} className="size-10 shrink-0 rounded-[29%] shadow-md" />
        <span className="hidden min-w-0 min-[420px]:block"><span className="block truncate text-[11px] font-extrabold uppercase tracking-[.14em] text-ink/65">{t('brand.location')}</span><span className="block truncate text-sm font-extrabold">HawaHisaab</span></span>
      </Link>
      {nav('glass hidden rounded-full lg:block')}
      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" onClick={share} className="glass-soft inline-flex size-11 items-center justify-center gap-2 rounded-full text-sm font-bold sm:w-auto sm:px-3" aria-label={t('app.share')}><Share2 size={16} aria-hidden="true" /><span className="hidden sm:inline">{t('app.share')}</span></button>
        <ThemeToggle />
        <LangToggle />
        <Link href="/settings" aria-label={t('app.settings')} aria-current={pathname === '/settings' ? 'page' : undefined} className="glass-soft grid size-11 place-items-center rounded-full aria-[current=page]:ring-2 aria-[current=page]:ring-clean-deep"><Settings size={18} aria-hidden="true" /></Link>
      </div>
    </header>
    {/* Pages read ?state= / ?preset= from the URL; a production build needs this boundary around them. */}
    <main className="mx-auto max-w-7xl px-4 pb-32 sm:px-7 lg:pb-10"><Suspense fallback={null}>{children}</Suspense></main>
    {nav('glass safe-bottom fixed inset-x-0 bottom-0 z-30 flex justify-center rounded-t-[1.75rem] pt-1 lg:hidden')}
  </div>
}
