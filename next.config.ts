import type { NextConfig } from 'next'
import { env } from './lib/env' // validates the environment: `next build` and `next start` exit non-zero on ENV_INVALID

const supabaseOrigin = env.NEXT_PUBLIC_SUPABASE_URL ? new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin : ''

/** TRD §6, Web. 'unsafe-inline' scripts: Next's inline bootstrap without a nonce (a nonce would force every page dynamic). */
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${supabaseOrigin}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ')

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  // Production only, so `next dev` (HMR, React refresh) keeps working.
  headers: async () =>
    process.env.NODE_ENV === 'production'
      ? [
          {
            source: '/:path*',
            headers: [
              { key: 'Content-Security-Policy', value: csp },
              { key: 'X-Content-Type-Options', value: 'nosniff' },
              { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
              { key: 'X-Frame-Options', value: 'DENY' },
              { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
              // Only onboarding asks for location; nothing uses the camera, microphone or payments.
              { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(), microphone=(), payment=(), usb=()' },
            ],
          },
        ]
      : [],
}

export default nextConfig
