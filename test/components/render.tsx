import { cleanup, render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { afterEach, vi } from 'vitest'
import { LanguageProvider, type Language } from '@/lib/i18n'

// Component-test helpers (jsdom): render inside the real LanguageProvider, and stub the browser APIs jsdom lacks.

afterEach(cleanup)

/** matchMedia: jsdom has none; the components ask for prefers-reduced-motion and the colour scheme. */
export function stubMatchMedia(reduce = false) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }))
}

/** render() inside LanguageProvider; as a wrapper, so rerender() keeps it. */
export const renderIn = (ui: ReactElement, lang: Language = 'en') =>
  render(ui, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <LanguageProvider initialLang={lang}>{children}</LanguageProvider>
    ),
  })
