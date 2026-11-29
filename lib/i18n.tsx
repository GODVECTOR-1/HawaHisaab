'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import en from '@/messages/en.json'
import hi from '@/messages/hi.json'

export type Language = 'en' | 'hi'
type Messages = typeof en
type LanguageContextValue = { lang: Language; setLang: (lang: Language) => void; t: (key: string, vars?: Record<string, string | number>) => string }
const LanguageContext = createContext<LanguageContextValue | null>(null)
const dictionaries: Record<Language, Messages> = { en, hi: hi as Messages }

export function LanguageProvider({ children, initialLang = 'en' }: { children: ReactNode; initialLang?: Language }) {
  const [lang, setLang] = useState<Language>(initialLang)
  // The choice (until AG-12a uses the saved household's lang) is a cookie (one year) that app/layout.tsx reads, so server and browser agree on the first render.
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  const value = useMemo<LanguageContextValue>(() => ({
    lang,
    setLang: (next: Language) => { document.cookie = `hh-lang=${next}; path=/; max-age=31536000; samesite=lax`; setLang(next) },
    t: (key, vars = {}) => {
      const text = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], dictionaries[lang])
      if (typeof text !== 'string') return key
      return Object.entries(vars).reduce((result, [name, value]) => result.replaceAll(`{${name}}`, String(value)), text)
    },
  }), [lang])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export function useLanguage() {
  const value = useContext(LanguageContext)
  if (!value) throw new Error('useLanguage must be used inside LanguageProvider')
  return value
}
