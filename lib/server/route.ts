import 'server-only'
import { serializeCookieHeader, type CookieOptions } from '@supabase/ssr'
import { isAuthRetryableFetchError, type SupabaseClient, type User } from '@supabase/supabase-js'
import { ipAddress } from '@vercel/functions'
import type { NextRequest } from 'next/server'
import type { z } from 'zod'
import type { ProblemCode } from '../core/schemas'
import { createSupabase } from './supabase'

// One wrapper for every route (TRD §2, API.md): rate limit → 32 KB body cap → zod → session → handler → problem+json + one log line.

export const REPO_URL = 'https://github.com/GODVECTOR-1/HawaHisaab'
export const MAX_BODY_BYTES = 32768

const PROBLEMS: Record<ProblemCode, { status: number; title: string; fix: string }> = {
  BAD_REQUEST: { status: 400, title: 'Bad request', fix: 'Correct the listed fields and retry.' },
  UNAUTHENTICATED: { status: 401, title: 'Not signed in', fix: 'Finish onboarding to sign in, then retry.' },
  NOT_FOUND: { status: 404, title: 'Not found', fix: 'Check the id: it must belong to your household.' },
  PAYLOAD_TOO_LARGE: { status: 413, title: 'Payload too large', fix: `Send at most ${MAX_BODY_BYTES} bytes.` },
  RATE_LIMITED: { status: 429, title: 'Too many requests', fix: 'Wait retryAfter seconds, then retry.' },
  AIR_UNAVAILABLE: { status: 502, title: 'Air data unavailable', fix: 'Retry in a minute.' },
  DB_UNAVAILABLE: { status: 503, title: 'Database unavailable', fix: 'Retry in a few seconds, at most 3 times.' },
  INTERNAL: { status: 500, title: 'Internal error', fix: 'Retry; if it keeps failing, report the requestId.' },
}

type Issue = { path: string; message: string }
type Extra = { retryAfter?: number; issues?: Issue[]; [field: string]: unknown }

/** Throw from a handler (or the wrapper) to answer with RFC 9457 problem+json. `detail` must never carry err.message or received values. */
export class RouteError extends Error {
  constructor(
    readonly code: ProblemCode,
    readonly detail: string,
    readonly extra: Extra = {},
  ) {
    super(code)
  }
}

function problem(err: RouteError, requestId: string): Response {
  const { status, title, fix } = PROBLEMS[err.code]
  const type = `${REPO_URL}/blob/main/docs/API.md#${err.code.toLowerCase()}`
  const headers = new Headers({ 'content-type': 'application/problem+json' })
  if (err.extra.retryAfter !== undefined) headers.set('retry-after', String(err.extra.retryAfter))
  return new Response(JSON.stringify({ type, title, status, detail: err.detail, code: err.code, fix, ...err.extra, requestId }), { status, headers })
}

// ── per-IP limit: fixed 1 h window per route, per function instance (best effort) ──
const WINDOW_MS = 3_600_000
const MAX_KEYS = 10_000
const windows = new Map<string, { count: number; resetAt: number }>()

/** Rate-limit key: the IP, or the /64 prefix for IPv6 (one subscriber usually holds a whole /64). */
export function ipKey(ip: string | undefined): string {
  if (!ip) return 'local'
  if (!ip.includes(':')) return ip
  if (ip.includes('.')) return ip.slice(ip.lastIndexOf(':') + 1) // IPv4-mapped IPv6
  const [head = '', tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
  return `${groups
    .slice(0, 4)
    .map(g => (parseInt(g, 16) || 0).toString(16))
    .join(':')}::/64`
}

/** Counts one request; returns the seconds until the window resets when over the limit, else 0. */
function overLimit(key: string, perHour: number, now: number): number {
  let entry = windows.get(key)
  if (!entry || entry.resetAt <= now) {
    windows.delete(key)
    if (windows.size >= MAX_KEYS) prune(now)
    entry = { count: 0, resetAt: now + WINDOW_MS }
    windows.set(key, entry)
  }
  entry.count += 1
  return entry.count > perHour ? Math.ceil((entry.resetAt - now) / 1000) : 0
}

/** Drops expired windows; if still full, the oldest ones (a Map iterates in insertion order). */
function prune(now: number): void {
  for (const [key, entry] of windows) if (entry.resetAt <= now) windows.delete(key)
  for (const key of windows.keys()) {
    if (windows.size < MAX_KEYS) break
    windows.delete(key)
  }
}

// ── input ──
/** Reads the body as bytes and stops past MAX_BODY_BYTES: Content-Length is never trusted (chunked bodies have none). */
async function readBody(request: Request): Promise<string> {
  if (!request.body) return ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    size += chunk.value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      throw new RouteError('PAYLOAD_TOO_LARGE', `The body is over ${MAX_BODY_BYTES} bytes (stopped reading at ${size}).`)
    }
    text += decoder.decode(chunk.value, { stream: true })
  }
  return text + decoder.decode()
}

/** GET/HEAD validate the query string; other methods the JSON body. Issues carry paths and zod's messages, never the received values. */
async function readInput(request: NextRequest, schema: z.ZodType | undefined): Promise<unknown> {
  const isQuery = request.method === 'GET' || request.method === 'HEAD'
  const text = isQuery ? '' : await readBody(request)
  if (!schema) return undefined
  let raw: unknown = Object.fromEntries(request.nextUrl.searchParams)
  if (!isQuery) {
    try {
      raw = JSON.parse(text)
    } catch {
      throw new RouteError('BAD_REQUEST', 'The body is not valid JSON.', { issues: [{ path: '', message: 'expected a JSON body' }] })
    }
  }
  const parsed = schema.safeParse(raw)
  if (parsed.success) return parsed.data
  const issues = parsed.error.issues.map(i => ({ path: i.path.join('.'), message: i.message }))
  throw new RouteError('BAD_REQUEST', 'Some fields are invalid.', { issues })
}

// ── session ──
type Pending = { cookies: { name: string; value: string; options: CookieOptions }[]; headers: Record<string, string> }

/** The caller's Supabase client from request.cookies; auth.getUser() validates the JWT with Supabase Auth. Unreachable → 503, not 401. */
async function authenticate(request: NextRequest, pending: Pending): Promise<{ supabase: SupabaseClient; user: User }> {
  const supabase = createSupabase({
    getAll: () => request.cookies.getAll(),
    setAll: (cookies, headers) => {
      pending.cookies.push(...cookies)
      Object.assign(pending.headers, headers)
    },
  })
  if (!supabase) throw new RouteError('DB_UNAVAILABLE', 'Supabase is not configured on this deployment.', { retryAfter: 5 })
  const { data, error } = await supabase.auth.getUser()
  if (isAuthRetryableFetchError(error)) throw new RouteError('DB_UNAVAILABLE', 'Supabase did not answer.', { retryAfter: 5 })
  if (!data.user) throw new RouteError('UNAUTHENTICATED', 'No valid session.')
  return { supabase, user: data.user }
}

// ── wrapper ──
export interface RouteContext<I> {
  request: NextRequest
  input: I
  requestId: string
}
export interface AuthedContext<I> extends RouteContext<I> {
  supabase: SupabaseClient
  user: User
}
interface Options<S> {
  limit?: { perHour: number }
  /** The query string for GET, else the JSON body. */
  input?: S
}
type Route = (request: NextRequest) => Promise<Response>

export function withRoute<S extends z.ZodType = z.ZodUndefined>(
  opts: Options<S> & { auth: 'required' },
  handler: (ctx: AuthedContext<z.output<S>>) => Promise<Response>,
): Route
export function withRoute<S extends z.ZodType = z.ZodUndefined>(
  opts: Options<S> & { auth: 'none' },
  handler: (ctx: RouteContext<z.output<S>>) => Promise<Response>,
): Route
export function withRoute(opts: Options<z.ZodType> & { auth: 'required' | 'none' }, handler: (ctx: AuthedContext<never>) => Promise<Response>): Route {
  return async request => {
    const started = performance.now()
    const requestId = request.headers.get('x-vercel-id') ?? crypto.randomUUID()
    const route = request.nextUrl.pathname
    const pending: Pending = { cookies: [], headers: {} }
    let res: Response
    let error: string | undefined
    try {
      if (opts.limit) {
        const wait = overLimit(`${route} ${ipKey(ipAddress(request))}`, opts.limit.perHour, Date.now())
        if (wait) throw new RouteError('RATE_LIMITED', `The limit is ${opts.limit.perHour} requests per hour from one network.`, { retryAfter: wait })
      }
      const input = await readInput(request, opts.input)
      const session = opts.auth === 'required' ? await authenticate(request, pending) : null
      res = await handler({ request, input, requestId, ...session } as AuthedContext<never>)
    } catch (err) {
      // Unexpected errors log their name and code location only: messages can carry user data.
      if (!(err instanceof RouteError)) error = err instanceof Error ? `${err.name} ${err.stack?.split('\n')[1]?.trim() ?? ''}` : 'non-error thrown'
      res = problem(err instanceof RouteError ? err : new RouteError('INTERNAL', 'Something went wrong on our side.'), requestId)
    }
    for (const { name, value, options } of pending.cookies) res.headers.append('set-cookie', serializeCookieHeader(name, value, options))
    for (const [key, value] of Object.entries(pending.headers)) res.headers.set(key, value)
    console.log(JSON.stringify({ requestId, route, method: request.method, status: res.status, ms: Math.round(performance.now() - started), error }))
    return res
  }
}
