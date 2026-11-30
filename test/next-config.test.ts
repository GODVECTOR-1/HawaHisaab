import { afterEach, describe, expect, it, vi } from 'vitest'
import config from '../next.config'

vi.mock('../lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co/' } }))

afterEach(() => vi.unstubAllEnvs())

describe('next.config headers', () => {
  it('production: the TRD §6 CSP with the Supabase origin, nosniff and Referrer-Policy on every path', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const [rule] = (await config.headers?.()) ?? []
    expect(rule?.source).toBe('/:path*')
    const headers = Object.fromEntries(rule?.headers.map(h => [h.key, h.value]) ?? [])
    expect(headers['Content-Security-Policy']).toContain("connect-src 'self' https://abc.supabase.co;")
    expect(headers['Content-Security-Policy']).toContain("frame-ancestors 'none'")
    expect(headers['Content-Security-Policy']).toContain("object-src 'none'")
    expect(headers['X-Content-Type-Options']).toBe('nosniff')
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin')
    expect(headers['X-Frame-Options']).toBe('DENY')
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin')
    expect(headers['Permissions-Policy']).toBe('geolocation=(self), camera=(), microphone=(), payment=(), usb=()')
  })

  it('development: no headers, so HMR keeps working', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    expect(await config.headers?.()).toEqual([])
  })
})
