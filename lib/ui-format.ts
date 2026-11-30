import type { AirResponse, Lang, PlanItem, PlanResponse, SourceInfo } from './core/schemas'
import { clockIst, formatClock } from './core/time'

// Display helpers for API data: every time shown is IST (lib/core/time.ts), ASCII digits in both languages.

/** An ISO time → '8:30 am' / 'सुबह 8:30 बजे'. */
export const timeLabel = (iso: string, lang: Lang): string => formatClock(clockIst(new Date(iso)), lang)

/** SourceBadge props: its text template adds "CPCB · " itself, so the name loses that prefix. */
export const badgeProps = (source: SourceInfo, lang: Lang) => ({
  kind: source.kind,
  name: source.name.replace(/^CPCB · /, ''),
  distanceKm: source.distanceKm,
  observedAt: timeLabel(source.observedAt, lang),
  stale: source.stale,
})

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
/** Wind direction in degrees → compass point. */
export const compass = (deg: number): string => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8] ?? 'N'

const best = (items: PlanItem[]) => [...items].sort((a, b) => (a.impact.deltaCig ?? 0) - (b.impact.deltaCig ?? 0))
/**
 * Each member's headline move for Today: their best "do" by Δcig, preferring one no earlier member already shows
 * (two members sharing a bedroom purifier would otherwise read the same).
 */
export function topMoves(plan: PlanResponse): Map<string, PlanItem | undefined> {
  const shown = new Set<string>()
  const out = new Map<string, PlanItem | undefined>()
  for (const m of plan.members) {
    const ranked = best(m.slots.flatMap(s => s.items).filter(i => i.kind === 'do'))
    const pick = ranked.find(i => !shown.has(i.text)) ?? ranked[0]
    if (pick) shown.add(pick.text)
    out.set(m.memberId, pick)
  }
  return out
}

type T = (key: string, vars?: Record<string, string | number>) => string
/**
 * The text share (PRD F11): air band + AQI with source and time, the plan's headline, each member's top move, the app
 * URL. Works before the plan arrives (air only).
 */
export function shareText(o: {
  air: AirResponse | null
  plan: PlanResponse | null
  names: ReadonlyMap<string, string>
  lang: Lang
  url: string
  t: T
}): string {
  const { air, plan, names, lang, url, t } = o
  const lines: string[] = []
  if (air) {
    const vars = {
      aqi: air.now.aqi ?? '',
      band: t(`bands.${air.now.band}`),
      source: air.now.source.name,
      time: timeLabel(air.now.source.observedAt, lang),
    }
    lines.push(t(air.now.aqi === null ? 'share.airNoAqi' : 'share.air', vars))
  }
  if (plan) {
    lines.push(plan.headline)
    for (const [id, move] of topMoves(plan)) {
      const name = names.get(id)
      if (name && move) lines.push(`• ${name}: ${move.text}`)
    }
  }
  lines.push(t('share.via', { url }))
  return lines.join('\n')
}
