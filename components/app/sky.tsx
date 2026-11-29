'use client'
import { useSearchParams } from 'next/navigation'
import { WeatherSky } from '@/components/hh'
import { airResponse } from '@/lib/household'
import type { Band } from '@/lib/types'
import { conditionOf } from '@/lib/weather'

// ?sky= previews each look until /api/air is wired (AG-12a); live data then sets it from Weather.code.
const previewCodes: Record<string, number> = { clear: 0, partly: 2, overcast: 3, fog: 45, drizzle: 53, rain: 63, storm: 95, snow: 73, night: 1 }

/** The weather and air every app page draws its sky from. */
export function useSkyNow() {
  const params = useSearchParams()
  const preview = params.get('sky')
  const state = params.get('state')
  const live = state === 'weather-missing' ? null : airResponse.weather
  const code = preview && preview in previewCodes ? previewCodes[preview] : live?.code ?? 2
  const isDay = preview === 'night' ? false : live?.isDay ?? true
  const band: Band = state === 'no-air-data' ? 'satisfactory' : airResponse.now.band
  return { live, condition: conditionOf(code), isDay, band }
}

export function SkyBackdrop() {
  const sky = useSkyNow()
  return <WeatherSky band={sky.band} condition={sky.condition} isDay={sky.isDay} windKmh={sky.live?.windKmh ?? 0} />
}
