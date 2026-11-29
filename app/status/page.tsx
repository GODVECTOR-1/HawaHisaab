import type { Metadata } from 'next'
import { env } from '@/lib/env'

export const metadata: Metadata = { title: 'Status · HawaHisaab', robots: { index: false } }

/** Deploy check (D-0): which services this deployment is configured for. Booleans only, never values. */
export default function StatusPage() {
  const rows = [
    ['Supabase configured', env.supabaseConfigured],
    ['Gemini configured', env.geminiConfigured],
    ['data.gov.in configured', env.cpcbConfigured],
  ] as const
  return (
    <main id="main" className="mx-auto max-w-md p-8">
      <h1 className="text-2xl font-extrabold">Status</h1>
      <dl className="mt-4 space-y-2">
        {rows.map(([label, configured]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt>{label}</dt>
            <dd className="font-bold">{configured ? 'yes' : 'no'}</dd>
          </div>
        ))}
      </dl>
    </main>
  )
}
