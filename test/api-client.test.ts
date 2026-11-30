import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError } from '../lib/api'

// The typed /api client: zod-parsed success, problem+json errors, offline and abort.
const reply = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })))
afterEach(() => vi.unstubAllGlobals())

describe('api client', () => {
  it('parses a good reply and sends the session cookie with an encoded query', async () => {
    reply(200, { places: [{ name: 'Pune', admin1: 'Maharashtra', lat: 18.5, lon: 73.9 }] })
    expect((await api.places('Pune & co')).places[0]?.name).toBe('Pune')
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      '/api/places?q=Pune%20%26%20co',
      expect.objectContaining({ credentials: 'same-origin' }),
    )
  })

  it('POSTs JSON for plan', async () => {
    reply(500, null)
    await api.plan({ householdId: 'h1', lang: 'en' }).catch(() => {})
    expect(vi.mocked(fetch).mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: '{"householdId":"h1","lang":"en"}',
    })
  })

  it('a problem+json error becomes ApiError with its code; a bad body leaves the problem null', async () => {
    const problem = {
      type: 'about:blank',
      title: 'Slow down',
      status: 429,
      detail: 'd',
      code: 'RATE_LIMITED',
      fix: 'wait',
      retryAfter: 120,
      requestId: 'req-1',
    }
    reply(429, problem)
    await expect(api.air(28.6, 77.2)).rejects.toMatchObject({ status: 429, problem: { code: 'RATE_LIMITED' } })
    reply(502, { nope: true })
    await expect(api.air(28.6, 77.2)).rejects.toMatchObject({ status: 502, problem: null })
  })

  it('offline → ApiError(0); an abort is re-thrown as is', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(api.places('x')).rejects.toEqual(new ApiError(0, null))
    const abort = new DOMException('aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort))
    await expect(api.places('x')).rejects.toBe(abort)
  })
})
