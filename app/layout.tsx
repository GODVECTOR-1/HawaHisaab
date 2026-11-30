import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, Noto_Sans_Devanagari } from 'next/font/google'
import './globals.css'
import { LanguageProvider } from '@/lib/i18n'
import { Suspense } from 'react'
import { cookies } from 'next/headers'

const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' })
const devanagari = Noto_Sans_Devanagari({ subsets: ['devanagari'], variable: '--font-noto', display: 'swap' })
const description =
  "See what today's air costs each member of your family, and the few changes that help most. Live CPCB air, an hourly forecast and a plan per person, in English and Hindi."
export const metadata: Metadata = {
  metadataBase: new URL('https://hawa-hisaab.vercel.app'),
  title: { default: 'HawaHisaab — clearer air, one step at a time', template: '%s · HawaHisaab' },
  description,
  icons: { icon: '/logo.svg' },
  openGraph: {
    type: 'website',
    siteName: 'HawaHisaab',
    title: 'HawaHisaab — clearer air, one step at a time',
    description,
    locale: 'en_IN',
  },
}
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f9fbf9' },
    { media: '(prefers-color-scheme: dark)', color: '#20232b' },
  ],
}
// Applies the saved (or system) theme before first paint, so dark mode never flashes light.
const themeScript =
  "try{var t=localStorage.getItem('hh-theme');document.documentElement.classList.toggle('dark',t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches)}catch(e){}"
// The language lives in a cookie so the server renders the same language the browser will (no mismatch, no English flash).
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const lang = (await cookies()).get('hh-lang')?.value === 'hi' ? 'hi' : 'en'
  return (
    <html lang={lang} data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${jakarta.variable} ${devanagari.variable} antialiased`}>
        <a
          href="#main"
          className="sr-only z-50 rounded-full bg-ink px-5 py-3 font-bold text-paper focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          {lang === 'hi' ? 'मुख्य सामग्री पर जाएँ' : 'Skip to content'}
        </a>
        <LanguageProvider initialLang={lang}>
          <Suspense fallback={null}>{children}</Suspense>
        </LanguageProvider>
        {process.env.VERCEL && <Analytics /> /* the insights endpoint exists only on Vercel */}
      </body>
    </html>
  )
}
