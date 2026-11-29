import type { HealthResponse } from '@/lib/core/schemas'
import { aiStatus } from '@/lib/server/gemini'
import { withRoute } from '@/lib/server/route'
import { pingDb } from '@/lib/server/supabase'

/**
 * API.md GET /api/health: ok = env valid (lib/env throws on import otherwise) AND one Supabase query answered → else 503.
 * CPCB age and AI state are informational only. The daily Vercel Cron calls this to keep Supabase awake.
 */
export const GET = withRoute({ auth: 'none', limit: { perHour: 60 } }, async () => {
  const [ok, ai] = await Promise.all([pingDb(), aiStatus()])
  // cpcbAgeMin: AG-7 fills it from the CPCB station index; null = no index.
  const body: HealthResponse = { ok, version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev', cpcbAgeMin: null, ...ai }
  return Response.json(body, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } })
})
