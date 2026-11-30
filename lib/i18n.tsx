'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import en from '@/messages/en.json'
import hi from '@/messages/hi.json'

export type Language = 'en' | 'hi'
type Messages = typeof en
type LanguageContextValue = {
  lang: Language
  setLang: (lang: Language) => void
  t: (key: string, vars?: Record<string, string | number>) => string
}
const LanguageContext = createContext<LanguageContextValue | null>(null)
const dictionaries: Record<Language, Messages> = { en, hi: hi as Messages }

/** The UI language (en/hi) and t(): the hh-lang cookie keeps the server and browser renders in the same language. */
export function LanguageProvider({ children, initialLang = 'en' }: { children: ReactNode; initialLang?: Language }) {
  const [lang, setLangState] = useState<Language>(initialLang)
  // The choice is a cookie (one year) that app/layout.tsx reads, so server and browser agree on the first render.
  // In the app, lib/app-data.tsx sets it from the saved household and saves changes back to it.
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const setLang = useCallback((next: Language) => {
    document.cookie = `hh-lang=${next}; path=/; max-age=31536000; samesite=lax`
    setLangState(next)
  }, [])
  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      t: (key, vars = {}) => {
        const text = key
          .split('.')
          .reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dictionaries[lang])
        if (typeof text !== 'string') return key
        return Object.entries(vars).reduce(
          (result, [name, value]) => result.replaceAll(`{${name}}`, String(value)),
          text,
        )
      },
    }),
    [lang, setLang],
  )
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

/** The language context: lang, setLang and t(key, vars). Throws outside LanguageProvider. */
export function useLanguage() {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguage must be used inside LanguageProvider')
  return value
}
