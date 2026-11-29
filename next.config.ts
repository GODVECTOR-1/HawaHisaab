import type { NextConfig } from 'next'
import './lib/env' // validates the environment: `next build` and `next start` exit non-zero on ENV_INVALID

const nextConfig: NextConfig = {
  images: { unoptimized: true },
}

export default nextConfig
