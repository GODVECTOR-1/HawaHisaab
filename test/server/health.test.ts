import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HealthResponse } from '../../lib/core/schemas'

const KEY = 'AIza-test-key-not-real'
const env = vi.hoisted(() => ({
  GEMINI_API_KEY: undefined as string | undefined,
  GEMINI_MODEL: 'gemini-3.8-flash',
  GEMINI_DAILY_CAP: 15,
}))
const pingDb = vi.hoisted(() => vi.fn<() => Promise<boolean>>())
vi.mock('../../lib/env', () => ({ env }))
vi.mock('../../lib/server/supabase', () => ({ pingDb, createSupabase: vi.fn() }))
const readIndex = vi.hoisted(() => vi.fn())
vi.mock('../../lib/server/cpcb', () => ({ readIndex }))

const fetchMock = vi.fn<typeof fetch>()
const answer = (status: number) => fetchMock.mockResolvedValue(new Response('{}', { status }))

/** Fresh modules per test: the AI probe result is kept per instance (module scope) for 10 min. */
async function health() {
  vi.resetModules()
  const { GET } = await import('../../app/api/health/route')
  const res = await GET(new NextRequest('http://localhost/api/health'))
  return { res, body: HealthResponse.parse(await res.json()) }
}

beforeEach(() => {
  Object.assign(env, { GEMINI_API_KEY: KEY, GEMINI_DAILY_CAP: 15 })
  pingDb.mockResolvedValue(true)
  readIndex.mockResolvedValue({ reason: 'error' })
  answer(200)
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  fetchMock.mockReset()
})

describe('GET /api/health', () => {
  it('200 when Supabase answers; AI probed with models.get, key in a header, never in the URL', async () => {
    const { res, body } = await health()
    expect(res.status).toBe(200)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(body).toEqual({ ok: true, version: 'dev', cpcbAgeMin: null, aiAvailable: true, aiReason: null })
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(String(url)).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash')
    expect(new Headers(init?.headers).get('x-goog-api-key')).toBe(KEY)
  })

  it('503 when the Supabase query fails; AI state still reported', async () => {
    pingDb.mockResolvedValue(false)
    const { res, body } = await health()
    expect(res.status).toBe(503)
    expect(body).toMatchObject({ ok: false, aiAvailable: true })
  })

  it('200 with CPCB down: cpcbAgeMin null is informational', async () => {
    const { res, body } = await health()
    expect(res.status).toBe(200)
    expect(body.cpcbAgeMin).toBeNull()
  })

  it('cpcbAgeMin = minutes since the feed last_update', async () => {
    readIndex.mockResolvedValue({
      index: { observedAt: new Date(Date.now() - 90 * 60_000).toISOString(), stations: [] },
    })
    expect((await health()).body.cpcbAgeMin).toBe(90)
  })

  it('aiReason no_key without a key and cap when GEMINI_DAILY_CAP is 0, without probing', async () => {
    env.GEMINI_API_KEY = undefined
    expect((await health()).body).toMatchObject({ ok: true, aiAvailable: false, aiReason: 'no_key' })
    Object.assign(env, { GEMINI_API_KEY: KEY, GEMINI_DAILY_CAP: 0 })
    expect((await health()).body).toMatchObject({ ok: true, aiAvailable: false, aiReason: 'cap' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([400, 401, 403])('aiReason auth when the probe returns %i', async status => {
    answer(status)
    expect((await health()).body).toMatchObject({ ok: true, aiAvailable: false, aiReason: 'auth' })
  })

  it.each([429, 500, 503])('AI stays available when the probe returns %i', async status => {
    answer(status)
    expect((await health()).body).toMatchObject({ aiAvailable: true, aiReason: null })
  })

  it('AI stays available when the probe times out (2 s)', async () => {
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'))
    expect((await health()).body).toMatchObject({ aiAvailable: true, aiReason: null })
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal)
  })
})

describe('aiStatus', () => {
  it('keeps the probe result for 10 minutes per instance', async () => {
    vi.resetModules()
    const { aiStatus } = await import('../../lib/server/gemini')
    answer(401)
    expect(await aiStatus(0)).toEqual({ aiAvailable: false, aiReason: 'auth' })
    answer(200)
    expect(await aiStatus(599_999)).toEqual({ aiAvailable: false, aiReason: 'auth' })
    expect(await aiStatus(600_000)).toEqual({ aiAvailable: true, aiReason: null })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
