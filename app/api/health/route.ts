import type { HealthResponse } from '@/lib/core/schemas'
import { env } from '@/lib/env'

// Stub until AG-6, which adds withRoute (60/h), the Supabase query, the live Gemini probe and the CPCB age.
// The env was validated on import; for now `ok` means Supabase is configured.
export function GET() {
  const body: HealthResponse = {
    ok: env.supabaseConfigured,
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
    cpcbAgeMin: null,
    aiAvailable: env.geminiConfigured && env.GEMINI_DAILY_CAP > 0,
    aiReason: !env.geminiConfigured ? 'no_key' : env.GEMINI_DAILY_CAP === 0 ? 'cap' : null,
  }
  return Response.json(body, { status: body.ok ? 200 : 503 })
}
