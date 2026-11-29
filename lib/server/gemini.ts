import 'server-only'
import type { HealthResponse } from '../core/schemas'
import { env } from '../env'

// AG-8 adds runGemini here; it also counts the per-instance daily cap and records auth errors from real calls.

type AiStatus = Pick<HealthResponse, 'aiAvailable' | 'aiReason'>
const PROBE_TTL_MS = 600_000
let probe: { at: number; authFailed: boolean } | null = null

/**
 * AI state for /api/health (AI.md, Gates): available = key set AND cap left AND no auth/permission error
 * (400 API_KEY_INVALID, 401, 403) from the live probe in the last 10 min. Timeouts, 5xx and 429 leave it available.
 */
export async function aiStatus(now = Date.now()): Promise<AiStatus> {
  if (!env.GEMINI_API_KEY) return { aiAvailable: false, aiReason: 'no_key' }
  if (env.GEMINI_DAILY_CAP === 0) return { aiAvailable: false, aiReason: 'cap' }
  if (!probe || now - probe.at >= PROBE_TTL_MS) probe = { at: now, authFailed: await probeAuthFailed(env.GEMINI_API_KEY) }
  return probe.authFailed ? { aiAvailable: false, aiReason: 'auth' } : { aiAvailable: true, aiReason: null }
}

/** models.get(GEMINI_MODEL) with a 2 s timeout: costs no tokens. The key goes in a header, never in the URL. */
async function probeAuthFailed(key: string): Promise<boolean> {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}`
    const res = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(2000), cache: 'no-store' })
    return [400, 401, 403].includes(res.status)
  } catch {
    return false
  }
}
