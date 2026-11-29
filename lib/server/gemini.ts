import 'server-only'
import {
  ApiError,
  FinishReason,
  GoogleGenAI,
  ThinkingLevel,
  type GenerateContentConfig,
  type GenerateContentParameters,
  type GenerateContentResponse,
  type Schema,
} from '@google/genai'
import { unstable_cache } from 'next/cache'
import type { FallbackReason, HealthResponse } from '../core/schemas'
import { todayIst } from '../core/time'
import { env } from '../env'
import { stubModel } from './e2e-stubs'
import { ipKey, overLimit } from './rate-limit'

// runGemini: the one wrapper over @google/genai for plan, room-coach and ask (docs/AI.md: model, time budget, gates,
// fallback reasons). State is per function instance: the daily count, the per-IP gate and recent auth failures.

const BUDGET_MS = 7000
const RETRY_MIN_MS = 3000
const GATE_PER_HOUR = 120
const AUTH_TTL_MS = 600_000
/** The lowest thinking level the model takes (AI.md: "thinking off or minimal"): MINIMAL, except gemini-3.8-flash,
 * which rejects it with a 400 (checked live in AG-8; Google's thinking docs say the same). */
const thinkingFor = (model: string) => ({ thinkingLevel: model.startsWith('gemini-3.8-flash') ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL })
const BLOCKED = new Set<string>([FinishReason.SAFETY, FinishReason.RECITATION, FinishReason.BLOCKLIST, FinishReason.PROHIBITED_CONTENT, FinishReason.SPII])

let client: GoogleGenAI | undefined
let authFailedAt: number | null = null
let probedAt = -Infinity
const daily = { day: '', count: 0 }

const usedToday = (now: number) => (daily.day === todayIst(new Date(now)) ? daily.count : 0)
const authFailed = (now: number) => authFailedAt !== null && now - authFailedAt < AUTH_TTL_MS
function countCall(now: number): void {
  const day = todayIst(new Date(now))
  if (daily.day !== day) Object.assign(daily, { day, count: 0 })
  daily.count++
}

/** AI.md Gates: key set AND daily cap left AND no auth/permission error from a call or the probe in the last 10 min. */
export const aiAvailable = (now = Date.now()): boolean => Boolean(env.GEMINI_API_KEY) && env.GEMINI_DAILY_CAP > usedToday(now) && !authFailed(now)

type AiStatus = Pick<HealthResponse, 'aiAvailable' | 'aiReason'>
/** /api/health's AI state, refreshed by a live models.get probe at most every 10 min. Timeouts, 5xx and 429 leave AI available. */
export async function aiStatus(now = Date.now()): Promise<AiStatus> {
  if (!env.GEMINI_API_KEY) return { aiAvailable: false, aiReason: 'no_key' }
  if (env.GEMINI_DAILY_CAP <= usedToday(now)) return { aiAvailable: false, aiReason: 'cap' }
  if (now - probedAt >= AUTH_TTL_MS) {
    probedAt = now
    authFailedAt = (await probeAuthFailed(env.GEMINI_API_KEY)) ? now : null
  }
  return authFailed(now) ? { aiAvailable: false, aiReason: 'auth' } : { aiAvailable: true, aiReason: null }
}

/** models.get(GEMINI_MODEL) with a 2 s timeout: no tokens. The key goes in a header, never in the URL. */
async function probeAuthFailed(key: string): Promise<boolean> {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}`
    const res = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(2000), cache: 'no-store' })
    return [400, 401, 403].includes(res.status)
  } catch {
    return false
  }
}

export interface GeminiTask<T> {
  system: string
  prompt: string
  schema: Schema
  temperature: number
  /** Parses and checks the model's JSON (null when it wasn't JSON); errors go into the one retry. */
  validate(raw: unknown): { ok: true; value: T } | { ok: false; errors: string[] }
}
/** `status`: Gemini's HTTP status when it answered with an error (logged, so 'upstream' can be told apart: 503 overload vs 400 bad request). */
export type GeminiOutcome<T> = { ok: true; value: T; model: string } | { ok: false; reason: FallbackReason; status?: number }
export type Failure = { reason: FallbackReason; status?: number }
export type ModelRequest = Pick<GenerateContentParameters, 'contents'> & { config: Omit<GenerateContentConfig, 'abortSignal' | 'thinkingConfig'> }

/** The gates every Gemini use passes first (AI.md Gates): key and no recent auth error, daily cap left, 120/h per IP. */
export function gate(ip: string | undefined, now = Date.now()): Failure | null {
  if (env.e2eStubs) return null
  if (!env.GEMINI_API_KEY || authFailed(now)) return { reason: 'unavailable' }
  if (env.GEMINI_DAILY_CAP <= usedToday(now)) return { reason: 'cap' }
  if (overLimit(`gemini ${ipKey(ip)}`, GATE_PER_HOUR, now)) return { reason: 'limit' }
  return null
}

/**
 * One generateContent call that never outlives `ms` (the timer both aborts the request and settles the race), counted
 * against the daily cap. Maps every failure to a fallback reason (AI.md table); auth errors switch AI off for 10 min.
 */
export async function callModel(request: ModelRequest, ms: number): Promise<{ res: GenerateContentResponse } | Failure> {
  if (env.e2eStubs) {
    const res = stubModel(request)
    return res ? { res } : { reason: 'unavailable' }
  }
  const key = env.GEMINI_API_KEY
  if (!key) return { reason: 'unavailable' }
  if (ms <= 0) return { reason: 'timeout' }
  if (env.GEMINI_DAILY_CAP <= usedToday(Date.now())) return { reason: 'cap' }
  countCall(Date.now())
  client ??= new GoogleGenAI({ apiKey: key })
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<'timeout'>(resolve => (timer = setTimeout(() => (controller.abort(), resolve('timeout')), ms)))
  try {
    const call = client.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: request.contents,
      config: { maxOutputTokens: 8192, ...request.config, thinkingConfig: thinkingFor(env.GEMINI_MODEL), abortSignal: controller.signal },
    })
    const res = await Promise.race([call, timeout])
    if (res === 'timeout') return { reason: 'timeout' }
    const finish = res.candidates?.[0]?.finishReason
    if (res.promptFeedback?.blockReason || (finish && BLOCKED.has(finish))) return { reason: 'safety' }
    return { res }
  } catch (err) {
    if (controller.signal.aborted) return { reason: 'timeout' }
    if (!(err instanceof ApiError)) return { reason: 'upstream' }
    if (err.status === 429) return { reason: 'upstream_busy', status: 429 }
    if (err.status === 401 || err.status === 403 || (err.status === 400 && err.message.includes('API_KEY_INVALID'))) {
      authFailedAt = Date.now()
      return { reason: 'unavailable', status: err.status }
    }
    return { reason: 'upstream', status: err.status }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Runs one structured Gemini task within 7 s: the gates, then one call and, only if ≥ 3 s remain, one retry after
 * invalid output (errors appended) or a 5xx/network error. Callers run it only on a cache miss, so cache hits never count.
 */
export async function runGemini<T>(task: GeminiTask<T>, ip: string | undefined, started = Date.now()): Promise<GeminiOutcome<T>> {
  const blocked = gate(ip, started)
  if (blocked) return { ok: false, reason: blocked.reason }
  let prompt = task.prompt
  let failure: Failure = { reason: 'timeout' }
  for (let n = 0; n < 2; n++) {
    const left = started + BUDGET_MS - Date.now()
    if (n > 0 && left < RETRY_MIN_MS) break
    const config = { systemInstruction: task.system, responseMimeType: 'application/json', responseSchema: task.schema, temperature: task.temperature }
    const result = await callModel({ contents: prompt, config }, left)
    if ('reason' in result) {
      failure = result
      if (result.reason !== 'upstream') break
      continue
    }
    let json: unknown = null
    try {
      json = JSON.parse(result.res.text ?? '')
    } catch {
      // not JSON: the validator rejects null
    }
    const checked = task.validate(json)
    if (checked.ok) return { ok: true, value: checked.value, model: env.GEMINI_MODEL }
    failure = { reason: 'invalid_output' }
    prompt = `${task.prompt}\n\nYour previous answer was rejected:\n- ${checked.errors.join('\n- ')}\nFix these and answer again.`
  }
  return failure.status === undefined ? { ok: false, reason: failure.reason } : { ok: false, reason: failure.reason, status: failure.status }
}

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
export async function sharedGemini<T>(key: string[], task: GeminiTask<T>, ip: string | undefined, force = false): Promise<Generated<T>> {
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
