import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Moon,
  Sun,
  Thermometer,
  Wind,
  type LucideIcon,
} from 'lucide-react'
import { useLanguage } from '@/lib/i18n'
import type { Condition } from '@/lib/weather'
export type Weather = {
  temperature: number
  humidity: number
  wind: number
  direction: string
  source: string
  condition?: Condition
  isDay?: boolean
}
const icons: Record<Condition, LucideIcon> = {
  clear: Sun,
  partly: CloudSun,
  overcast: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  storm: CloudLightning,
  snow: CloudSnow,
}
export function WeatherLine({ weather }: { weather: Weather | null }) {
  const { t } = useLanguage()
  if (!weather) return null
  const c = weather.condition
  const Icon = c
    ? weather.isDay === false
      ? c === 'clear'
        ? Moon
        : c === 'partly'
          ? CloudMoon
          : icons[c]
      : icons[c]
    : null
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-medium text-ink/80 dark:text-white/85">
      {c && Icon && (
        <span className="inline-flex items-center gap-1.5 font-bold">
          <Icon size={16} aria-hidden="true" />
          {t(`weather.${c}`)}
        </span>
      )}
      <span className="inline-flex items-center gap-1.5">
        <Thermometer size={16} aria-hidden="true" />
        {t('common.temperature', { value: weather.temperature })}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Droplets size={16} aria-hidden="true" />
        {t('common.humidity', { value: weather.humidity })}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <Wind size={16} aria-hidden="true" />
        {t('common.wind', { value: weather.wind, direction: weather.direction })}
      </span>
      <span className="text-xs opacity-70">{weather.source}</span>
    </div>
  )
}
