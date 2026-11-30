import type { z } from 'zod'
import {
  AirResponse,
  AskResponse,
  PlacesResponse,
  PlanResponse,
  Problem,
  RoomCoachResponse,
  type Lang,
} from './core/schemas'

// Typed client for the same-origin /api/* routes (cookies carry the session). Responses are zod-parsed; errors
// arrive as RFC 9457 problem+json (API.md) and become ApiError.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Problem | null,
  ) {
    super(problem?.code ?? `HTTP ${status}`)
  }
}

async function call<S extends z.ZodType>(path: string, schema: S, init: RequestInit = {}): Promise<z.output<S>> {
  let res: Response
  try {
    res = await fetch(path, { ...init, credentials: 'same-origin' })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, null) // offline or the request never reached us
  }
  const body: unknown = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, Problem.safeParse(body).data ?? null)
  return schema.parse(body)
}

const post = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  air: (lat: number, lon: number) => call(`/api/air?lat=${lat}&lon=${lon}`, AirResponse),
  places: (q: string, signal?: AbortSignal) =>
    call(`/api/places?q=${encodeURIComponent(q)}`, PlacesResponse, { signal }),
  plan: (body: { householdId: string; lang: Lang; force?: boolean }) => call('/api/plan', PlanResponse, post(body)),
  roomCoach: (body: { householdId: string; lang: Lang }) => call('/api/room-coach', RoomCoachResponse, post(body)),
  ask: (body: {
    householdId: string
    message: string
    history: { role: 'user' | 'model'; text: string }[]
    lang: Lang
  }) => call('/api/ask', AskResponse, post(body)),
}

/** UI copy for a failed call (keys in messages/*.json); 429 names the wait from retryAfter. */
export function errorCopy(err: unknown, t: (key: string, vars?: Record<string, string | number>) => string): string {
  if (!(err instanceof ApiError)) return t('common.genericError')
  if (err.status === 0) return t('common.offline')
  if (err.problem?.code === 'RATE_LIMITED')
    return t('today.rateLimited', { minutes: Math.max(1, Math.ceil((err.problem.retryAfter ?? 60) / 60)) })
  if (err.problem?.code === 'AIR_UNAVAILABLE') return t('today.noAir')
  return t('common.genericError')
}
