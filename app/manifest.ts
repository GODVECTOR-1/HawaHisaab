import type { MetadataRoute } from 'next'

/** Installable web app (PLAN.md Architecture: device friendly). The logo is an SVG, so one file serves both sizes. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'HawaHisaab',
    short_name: 'HawaHisaab',
    description: 'Everyday air quality, made actionable.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f9fbf9',
    theme_color: '#f9fbf9',
    icons: [
      { src: '/logo.svg', sizes: '192x192', type: 'image/svg+xml', purpose: 'any' },
      { src: '/logo.svg', sizes: '512x512', type: 'image/svg+xml', purpose: 'any' },
    ],
  }
}
