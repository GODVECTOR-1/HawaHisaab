'use client'
import { BedDouble, BookOpen, CookingPot, DoorOpen, Sofa } from 'lucide-react'
import { ImpactChip } from '@/components/hh'
import { bandDetails } from '@/lib/aqi'
import type { RoomCoachResponse } from '@/lib/core/schemas'
import { formatClock } from '@/lib/core/time'
import { useLanguage } from '@/lib/i18n'

const iconByKind = { bedroom: BedDouble, living: Sofa, kitchen: CookingPot, study: BookOpen, other: DoorOpen }

type Room = RoomCoachResponse['rooms'][number]

/** One room: its indoor band and PM2.5, minutes to safe with the windows shut, whether to air it now, and tips. */
export function RoomCard({ room, index }: { room: Room; index: number }) {
  const { t, lang } = useLanguage()
  const Icon = iconByKind[room.kind as keyof typeof iconByKind] ?? DoorOpen
  const band = bandDetails[room.band]
  const minutes = room.minutesToSafe
  return (
    <article className="glass rise-in rounded-3xl p-5" style={{ animationDelay: `${index * 80}ms` }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-clean/10 text-clean-deep">
            <Icon size={20} aria-hidden="true" />
          </span>
          <h2 className="truncate font-extrabold">{room.name}</h2>
        </div>
        <span
          className="shrink-0 rounded-full px-3 py-1 text-xs font-extrabold"
          style={{ backgroundColor: band.fill, color: band.foreground }}
        >
          {t(`bands.${room.band}`)}
        </span>
      </div>
      <p className="mt-5 text-[13px] font-semibold text-ink/65 dark:text-white/60">
        {t('home.pmEstimate', { value: room.indoorPm25Now })}
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span
          className={`grid size-14 shrink-0 place-items-center rounded-full border-[5px] text-xs font-extrabold ${minutes === null ? 'border-ember/40' : 'border-clean/40'}`}
        >
          {minutes === null ? '—' : `${minutes}m`}
        </span>
        <span className="text-sm font-semibold text-ink/65 dark:text-white/70">
          {minutes === null ? t('home.notToday') : minutes === 0 ? t('home.safeNow') : t('home.safeIn', { minutes })}
        </span>
      </div>
      <div className="mt-4 rounded-2xl bg-ink/5 p-3 dark:bg-white/5">
        <p className="text-sm font-extrabold">
          {t('home.ventilate')} {room.ventilateNow ? t('home.yes') : t('home.no')}
        </p>
        <p className="mt-1 text-xs text-ink/65 dark:text-white/65">{room.ventilateReason}</p>
      </div>
      {room.bestVentilationHour && (
        <p className="mt-4 text-xs font-bold text-clean-deep">
          {t('home.bestHour', { range: formatClock(room.bestVentilationHour, lang) })}
        </p>
      )}
      <p className="mt-2 text-[13px] leading-6 text-ink/65 dark:text-white/60">{room.explanation}</p>
      {room.tips.length > 0 && (
        <ul className="mt-4 space-y-2">
          {room.tips.map(tip => (
            <li key={tip.actionId} className="rounded-2xl bg-ink/[.03] p-3 dark:bg-white/5">
              <p className="text-sm font-bold leading-snug">{tip.text}</p>
              <div className="mt-2">
                <ImpactChip impact={tip.impact} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
