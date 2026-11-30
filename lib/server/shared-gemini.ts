import 'server-only'
import { unstable_cache } from 'next/cache'
import type { FallbackReason } from '../core/schemas'
import { env } from '../env'
import { runGemini, type GeminiTask } from './gemini'

// The shared Gemini answer cache for plan and room-coach (AI.md §4.6), apart from runGemini so each file stays small.

/** A Gemini fallback, thrown so a cache around the call never keeps one. */
export class Fallback extends Error {
  constructor(
    readonly reason: FallbackReason,
    readonly status?: number,
  ) {
    super(reason)
  }
}
export interface Generated<T> {
  value: T
  model: string
  generatedAt: string
  /** True when served from the shared cache (no Gemini call). */
  cached: boolean
}

/**
 * runGemini behind a cache shared by every household with the same id-free input (AI.md §4.6: 6 h, keyed with the
 * model and deploy) unless `force`. Throws Fallback on any fallback, so a rules answer is never cached. Read `ip`
 * before calling: Next rejects request headers inside unstable_cache.
 */
export async function sharedGemini<T>(
  key: string[],
  task: GeminiTask<T>,
  ip: string | undefined,
  force = false,
): Promise<Generated<T>> {
  let ran = false
  const run = async () => {
    ran = true
    const out = await runGemini(task, ip)
    if (!out.ok) throw new Fallback(out.reason, out.status)
    return { value: out.value, model: out.model, generatedAt: new Date().toISOString() }
  }
  const parts = [...key, env.GEMINI_MODEL, process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev']
  const fresh = force ? await run() : await unstable_cache(run, parts, { revalidate: 21600 })()
  return { ...fresh, cached: !ran }
}
