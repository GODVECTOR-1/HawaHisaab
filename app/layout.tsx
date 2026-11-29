import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Plus_Jakarta_Sans, Noto_Sans_Devanagari } from 'next/font/google'
import './globals.css'
import { LanguageProvider } from '@/lib/i18n'
import { Suspense } from 'react'
import { cookies } from 'next/headers'

const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', display: 'swap' })
const devanagari = Noto_Sans_Devanagari({ subsets: ['devanagari'], variable: '--font-noto', display: 'swap' })
export const metadata: Metadata = { title: 'HawaHisaab — clearer air, one step at a time', description: 'Everyday air quality, made actionable.', icons: { icon: '/logo.svg' } }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', colorScheme: 'light dark', themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f9fbf9' }, { media: '(prefers-color-scheme: dark)', color: '#20232b' }] }
// Applies the saved (or system) theme before first paint, so dark mode never flashes light.
const themeScript = "try{var t=localStorage.getItem('hh-theme');document.documentElement.classList.toggle('dark',t?t==='dark':matchMedia('(prefers-color-scheme: dark)').matches)}catch(e){}"
// The language lives in a cookie so the server renders the same language the browser will (no mismatch, no English flash).
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
 const lang = (await cookies()).get('hh-lang')?.value === 'hi' ? 'hi' : 'en'
 return <html lang={lang} data-scroll-behavior="smooth" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head><body className={`${jakarta.variable} ${devanagari.variable} antialiased`}><LanguageProvider initialLang={lang}><Suspense fallback={null}>{children}</Suspense></LanguageProvider>{process.env.NODE_ENV === 'production' && <Analytics />}</body></html>
}
