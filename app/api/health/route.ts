import type { HealthResponse } from '@/lib/core/schemas'
import { readIndex } from '@/lib/server/cpcb'
import { aiStatus } from '@/lib/server/gemini'
import { withRoute } from '@/lib/server/route'
import { pingDb } from '@/lib/server/supabase'

/**
 * API.md GET /api/health: ok = env valid (lib/env throws on import otherwise) AND one Supabase query answered → else 503.
 * CPCB age (minutes since the feed's last_update; null without an index) and AI state are informational only.
 * The daily Vercel Cron calls this to keep Supabase awake.
 */
export const GET = withRoute({ auth: 'none', limit: { perHour: 60 } }, async () => {
  const [ok, ai, cpcb] = await Promise.all([pingDb(), aiStatus(), readIndex()])
  const cpcbAgeMin = 'index' in cpcb ? Math.round((Date.now() - Date.parse(cpcb.index.observedAt)) / 60_000) : null
  const body: HealthResponse = {
    ok,
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev',
    cpcbAgeMin,
    ...ai,
  }
  return Response.json(body, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } })
})
