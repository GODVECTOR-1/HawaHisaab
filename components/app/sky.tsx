'use client'
import { useSearchParams } from 'next/navigation'
import { WeatherSky } from '@/components/hh'
import { useAppData } from '@/lib/app-data'
import type { Band } from '@/lib/core/schemas'
import { conditionOf } from '@/lib/weather'

// ?sky= previews each look (design review); otherwise /api/air's Weather.code and isDay set it.
const previewCodes: Record<string, number> = { clear: 0, partly: 2, overcast: 3, fog: 45, drizzle: 53, rain: 63, storm: 95, snow: 73, night: 1 }

/** The weather and air every app page draws its sky from. Before air arrives (or without it) the sky is neutral. */
export function useSkyNow() {
  const preview = useSearchParams().get('sky')
  const { air } = useAppData()
  const live = air?.weather ?? null
  const code = preview && preview in previewCodes ? (previewCodes[preview] ?? 2) : (live?.code ?? 2)
  const isDay = preview === 'night' ? false : (live?.isDay ?? true)
  const band: Band = air?.now.band ?? 'satisfactory'
  return { live, condition: conditionOf(code), isDay, band }
}

export function SkyBackdrop() {
  const sky = useSkyNow()
  return <WeatherSky band={sky.band} condition={sky.condition} isDay={sky.isDay} windKmh={sky.live?.windKmh ?? 0} />
}
