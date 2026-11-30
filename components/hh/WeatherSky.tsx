'use client'
import { useEffect, useState } from 'react'
import type { Band } from '@/lib/core/schemas'
import { skyLook, type Condition } from '@/lib/weather'
import { CloudSky } from './CloudSky'
import { Precipitation } from './Precipitation'

/**
 * Today's live background: clouds and colour from the weather, haze from the AQI band,
 * rain/snow/lightning on top. Sets <html data-sky="dark"> while a dark sky is showing so
 * `.sky-text` content (header, AQI hero) switches to light text.
 */
export function WeatherSky({
  band,
  condition,
  isDay,
  windKmh,
}: {
  band: Band
  condition: Condition
  isDay: boolean
  windKmh: number
}) {
  const look = skyLook(condition, isDay, band)
  // The moon goes where no text is: right of the AQI on tall phones, left of the sheet on wide screens.
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const m = matchMedia('(min-aspect-ratio: 1/1)')
    const on = () => setWide(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  const sun = look.moon > 0 ? { x: wide ? 38 : 64, y: 88 } : look.sun
  useEffect(() => {
    document.documentElement.dataset.sky = look.dark ? 'dark' : 'light'
    return () => {
      delete document.documentElement.dataset.sky
    }
  }, [look.dark])
  return (
    <div
      aria-hidden="true"
      className="weather-sky fixed inset-0 -z-10"
      style={{ background: `linear-gradient(180deg, ${look.zenith}, ${look.horizon})` }}
    >
      <CloudSky
        background={look.zenith}
        baseColor={look.horizon}
        accentColor={look.cloud}
        density={look.density}
        size={look.size}
        speed={look.speed}
        clouds={{ softness: look.softness, shadow: look.shadow, cirrus: look.cirrus }}
        sun={{ ...sun, glow: look.glow }}
        pointer={look.pointer}
        stars={look.stars}
        moon={look.moon}
        maxDpr={look.stars > 0 ? 2 : 1}
      />
      <Precipitation precip={look.precip} windKmh={windKmh} />
      {/* A soft veil at the bottom so the sheet's top edge never sits on a busy cloud. */}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/10 to-transparent" />
    </div>
  )
}
