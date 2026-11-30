import { readFileSync } from 'node:fs'
import { AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ProblemCode } from '../../lib/core/schemas'
import { ipKey } from '../../lib/server/rate-limit'
import { REPO_URL, RouteError, withRoute } from '../../lib/server/route'

const getUser = vi.fn()
vi.mock('../../lib/server/supabase', () => ({
  createSupabase: vi.fn((cookies: { setAll: (c: unknown[], h: Record<string, string>) => void }) => ({
    auth: {
      getUser: async () => {
        cookies.setAll([{ name: 'sb-token', value: 'refreshed', options: { path: '/', httpOnly: true } }], {
          'cache-control': 'private, no-store',
        })
        return getUser()
      },
    },
  })),
}))

const user = { id: '00000000-0000-4000-8000-000000000001' }
const Body = z.object({ householdId: z.uuid(), message: z.string().max(10) })
const owned = new Set(['11111111-1111-4111-8111-111111111111'])
const POST = withRoute({ auth: 'required', input: Body }, async ({ input, user: who }) => {
  if (!owned.has(input.householdId)) throw new RouteError('NOT_FOUND', 'Household not found.')
  return Response.json({ ok: true, user: who.id })
})
const boom = withRoute({ auth: 'none' }, async () => {
  throw new Error('secret value 42 in a message')
})
const limited = withRoute({ auth: 'none', limit: { perHour: 3 } }, async () => Response.json({ ok: true }))

let n = 0
const ip = () => `203.0.113.${++n}`
const post = (body: string | ReadableStream, headers: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api/test', {
    method: 'POST',
    body,
    headers: { 'x-real-ip': ip(), ...headers },
    duplex: 'half',
  } as NonNullable<ConstructorParameters<typeof NextRequest>[1]>)
const valid = JSON.stringify({ householdId: [...owned][0], message: 'hi' })

async function expectProblem(res: Response, status: number, code: ProblemCode) {
  expect(res.status).toBe(status)
  expect(res.headers.get('content-type')).toBe('application/problem+json')
  const body = await res.json()
  expect(body).toMatchObject({ type: `${REPO_URL}/blob/main/docs/API.md#${code.toLowerCase()}`, status, code })
  for (const field of ['title', 'detail', 'fix', 'requestId']) expect(body[field], field).toEqual(expect.any(String))
  return body
}

let log: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  getUser.mockResolvedValue({ data: { user }, error: null })
  log = vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('withRoute', () => {
  it('200: validated input and the session user reach the handler; refreshed cookies reach the response', async () => {
    const res = await POST(post(valid))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true, user: user.id })
    expect(res.headers.get('set-cookie')).toMatch(/^sb-token=refreshed; Path=\/; HttpOnly/)
    expect(res.headers.get('cache-control')).toBe('private, no-store')
  })

  it('400: issues list the paths, never the received values', async () => {
    const body = await expectProblem(
      await POST(post(JSON.stringify({ householdId: 'not-a-uuid', message: 'way too long here' }))),
      400,
      'BAD_REQUEST',
    )
    expect(body.issues.map((i: { path: string }) => i.path).sort()).toEqual(['householdId', 'message'])
    expect(JSON.stringify(body)).not.toMatch(/not-a-uuid|way too long/)
    await expectProblem(await POST(post('{broken')), 400, 'BAD_REQUEST')
  })

  it('401 without a session; 503 (not 401) when Supabase Auth is unreachable', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() })
    await expectProblem(await POST(post(valid)), 401, 'UNAUTHENTICATED')
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError('fetch failed', 0) })
    const res = await POST(post(valid))
    await expectProblem(res, 503, 'DB_UNAVAILABLE')
    expect(res.headers.get('retry-after')).toBe('5')
  })

  it('404 from the handler', async () => {
    await expectProblem(
      await POST(post(JSON.stringify({ householdId: '22222222-2222-4222-8222-222222222222', message: 'hi' }))),
      404,
      'NOT_FOUND',
    )
  })

  it('413 over 32768 bytes measured on the bytes read, whatever Content-Length says', async () => {
    const big = JSON.stringify({ householdId: [...owned][0], message: 'x'.repeat(40_000) })
    await expectProblem(await POST(post(big, { 'content-length': '10' })), 413, 'PAYLOAD_TOO_LARGE')
    const chunk = new TextEncoder().encode('x'.repeat(10_000))
    let sent = 0
    const chunked = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent++ < 4) c.enqueue(chunk)
        else c.close()
      },
    })
    const req = post(chunked)
    expect(req.headers.get('content-length')).toBeNull()
    const body = await expectProblem(await POST(req), 413, 'PAYLOAD_TOO_LARGE')
    expect(body.detail).toContain('32768')
    expect(sent).toBeLessThan(5) // stopped reading once over the cap
  })

  it('429 after the per-IP limit with retryAfter and Retry-After; another IP is unaffected', async () => {
    const get = (addr: string) =>
      limited(new NextRequest('http://localhost/api/limited', { headers: { 'x-real-ip': addr } }))
    for (let i = 0; i < 3; i++) expect((await get('198.51.100.7')).status).toBe(200)
    const res = await get('198.51.100.7')
    const body = await expectProblem(res, 429, 'RATE_LIMITED')
    expect(body.retryAfter).toBeGreaterThan(3500)
    expect(res.headers.get('retry-after')).toBe(String(body.retryAfter))
    expect((await get('198.51.100.8')).status).toBe(200)
    // IPv6: the same /64 shares one window
    for (let i = 0; i < 3; i++) await get(`2001:db8:1:2::${i + 1}`)
    expect((await get('2001:db8:1:2:ffff::9')).status).toBe(429)
    expect((await get('2001:db8:1:3::1')).status).toBe(200)
  })

  it('500 INTERNAL never echoes err.message; one JSON log line per request without it', async () => {
    const res = await boom(new NextRequest('http://localhost/api/boom', { headers: { 'x-vercel-id': 'bom1::abc' } }))
    const body = await expectProblem(res, 500, 'INTERNAL')
    expect(body.requestId).toBe('bom1::abc')
    expect(JSON.stringify(body)).not.toContain('secret')
    expect(log).toHaveBeenCalledTimes(1)
    const line = JSON.parse(String(log.mock.calls[0]?.[0]))
    expect(line).toMatchObject({
      requestId: 'bom1::abc',
      route: '/api/boom',
      method: 'GET',
      status: 500,
      ms: expect.any(Number),
    })
    expect(line.error).toMatch(/^Error /)
    expect(String(log.mock.calls[0]?.[0])).not.toContain('secret')
  })
})

describe('ipKey', () => {
  it.each([
    [undefined, 'local'],
    ['203.0.113.9', '203.0.113.9'],
    ['::ffff:203.0.113.9', '203.0.113.9'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0db8:0001:0002::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('%s → %s', (input, key) => expect(ipKey(input)).toBe(key))
})

describe('API.md', () => {
  it('has an anchor for every problem code', () => {
    // GitHub heading slugs: lowercase, punctuation other than - and _ dropped, spaces → -.
    const slugs = [...readFileSync('docs/API.md', 'utf8').matchAll(/^#{1,6} (.+)$/gm)].map(([, h = '']) =>
      h
        .toLowerCase()
        .replace(/[^\w\- ]/g, '')
        .replace(/ /g, '-'),
    )
    for (const code of ProblemCode.options) expect(slugs, code).toContain(code.toLowerCase())
  })
})
