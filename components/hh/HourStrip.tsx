'use client'
import { useLanguage } from '@/lib/i18n'
import { bandDetails, type Band } from '@/lib/aqi'
type Point = { time: string; pm25: number; band: Band }
export function HourStrip({
  points,
  windows,
  now,
  range,
}: {
  points: Point[]
  windows: { start: number; end: number; leastBad: boolean }[]
  now: number
  range?: string
}) {
  const { t } = useLanguage()
  const max = Math.max(...points.map(p => p.pm25), 1)
  const inWindow = (i: number) => windows.some(w => i >= w.start && i < w.end)
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold text-ink/65 dark:text-white/60">{t('common.model')}</span>
        <span className="rounded-full bg-breath px-3 py-1.5 text-xs font-extrabold text-night">
          {t('common.cleanest', { range: range ?? t('common.cleanWindow') })}
        </span>
      </div>
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrolling region must take keyboard focus to scroll (WCAG 2.1.1)
        tabIndex={0}
        role="region"
        aria-label={t('common.model')}
        className="relative overflow-x-auto rounded-lg pb-2"
      >
        <div className="flex min-w-[456px] items-end gap-1" aria-hidden="true">
          {points.map((p, i) => (
            <div key={p.time} className="flex min-w-0 flex-1 flex-col items-center gap-2">
              <span className={`h-2 text-[9px] font-extrabold ${i === now ? 'text-clean-deep' : ''}`}>
                {i === now ? t('common.now') : ''}
              </span>
              <div
                className={`flex h-28 w-full items-end rounded-full p-0.5 ${inWindow(i) ? 'bg-breath/70 shadow-[0_0_16px_rgba(110,220,180,.38)]' : ''} ${i === now ? 'ring-2 ring-clean-deep/40' : ''}`}
              >
                <div
                  className="w-full rounded-full"
                  style={{
                    height: `${Math.max(12, (p.pm25 / max) * 100)}%`,
                    backgroundColor: bandDetails[p.band].fill,
                    animation: `bar-in .4s ${i * 25}ms both`,
                  }}
                  title={`${p.time} · PM2.5 ${p.pm25}`}
                />
              </div>
              <span className="text-[9px] font-bold text-ink/65 dark:text-white/65">{p.time.slice(0, 2)}</span>
            </div>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{t('common.model')}</caption>
        <thead>
          <tr>
            <th>{t('common.timeColumn')}</th>
            <th>{t('common.pm25Column')}</th>
            <th>{t('common.bandColumn')}</th>
          </tr>
        </thead>
        <tbody>
          {points.map(p => (
            <tr key={p.time}>
              <td>{p.time}</td>
              <td>{p.pm25}</td>
              <td>{t(`bands.${p.band}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
