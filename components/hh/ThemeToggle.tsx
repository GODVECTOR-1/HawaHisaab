'use client'
import { useSyncExternalStore } from 'react'
import { Moon, Sun } from 'lucide-react'
import { useLanguage } from '@/lib/i18n'

const watchTheme = (onChange: () => void) => {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}
/** True while the page is in dark mode (the `.dark` class on <html>); follows every toggle. */
export const useIsDark = () =>
  useSyncExternalStore(
    watchTheme,
    () => document.documentElement.classList.contains('dark'),
    () => false,
  )

/** Light/dark switch. The choice is saved on this device; the inline script in app/layout.tsx applies it before first paint. */
export function ThemeToggle() {
  const { t } = useLanguage()
  const dark = useIsDark()
  const toggle = () => {
    document.documentElement.classList.toggle('dark', !dark)
    localStorage.setItem('hh-theme', dark ? 'light' : 'dark')
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={dark}
      aria-label={t('app.darkMode')}
      title={t('app.darkMode')}
      className="glass-soft grid size-11 shrink-0 place-items-center rounded-full transition-transform active:scale-95"
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  )
}
