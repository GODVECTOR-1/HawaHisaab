'use client'
import { WeatherSky } from '@/components/hh/WeatherSky'
import { useSkyNow } from './sky'

/**
 * The live weather sky behind every app page. Loaded on its own (AppShell, next/dynamic) so the WebGL code never
 * delays the page's first render; its CSS gradient fallback paints at once.
 */
export default function SkyBackdrop() {
  const sky = useSkyNow()
  return <WeatherSky band={sky.band} condition={sky.condition} isDay={sky.isDay} windKmh={sky.live?.windKmh ?? 0} />
}
