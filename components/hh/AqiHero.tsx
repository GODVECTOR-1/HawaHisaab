'use client'
import { bandDetails, type Band } from '@/lib/aqi'
import { useLanguage } from '@/lib/i18n'
import { useTween } from '@/lib/useTween'
import { SourceBadge, type SourceKind } from './SourceBadge'
import { WeatherLine, type Weather } from './WeatherLine'
export function AqiHero({
  aqi,
  band,
  label,
  source,
  weather,
  updatedAt,
}: {
  aqi: number | null
  band: Band
  label: string
  source: { kind: SourceKind; name: string; distanceKm?: number | null; observedAt?: string; stale?: boolean }
  weather: Weather | null
  updatedAt: string
}) {
  const { t } = useLanguage()
  const shown = useTween(aqi ?? 0)
  const Icon = bandDetails[band].icon
  return (
    <header className="sky-text relative z-10 flex w-full flex-col justify-end gap-6 px-1 pb-10 pt-6 text-ink dark:text-white min-h-[420px] sm:min-h-[360px] sm:px-4 lg:min-h-[420px]">
      <div>
        <h1 className="text-sm font-bold opacity-75">{t('common.title')}</h1>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <span
            className="text-[5.2rem] font-extrabold leading-[.9] tracking-[-.07em] tabular-nums sm:text-[7rem]"
            aria-label={aqi === null ? '—' : `AQI ${aqi}`}
          >
            {aqi === null ? '—' : Math.round(shown)}
          </span>
          <span
            className="mb-2 inline-flex min-h-10 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-extrabold shadow-sm"
            style={{ backgroundColor: bandDetails[band].fill, color: bandDetails[band].foreground }}
          >
            <Icon size={18} aria-hidden="true" />
            {label}
          </span>
        </div>
        <p className="mt-3 text-sm font-semibold opacity-80">
          {t('common.hours')} · {t('common.updated', { time: updatedAt })}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <SourceBadge {...source} />
        </div>
        <div className="mt-3">
          <WeatherLine weather={weather} />
        </div>
      </div>
    </header>
  )
}
