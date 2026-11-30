import { FORECAST } from './constants'
import { hourClock } from './time'

export interface CleanWindow {
  start: string
  end: string
  meanPm25: number
  leastBad: boolean
}

const { minScale, maxScale, fadeHours, windowFrom, windowTo } = FORECAST.value
const usable = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length

/**
 * Anchor for the CAMS forecast: r0 = clamp(CPCB PM2.5 / Open-Meteo PM2.5 over the same period, 0.5, 3.0);
 * 1 when either value is missing (SCIENCE §3).
 */
export function scaleFactor(cpcbPm25: number | null, omComparable: number | null): number {
  if (!usable(cpcbPm25) || !usable(omComparable)) return 1
  return Math.min(maxScale, Math.max(minScale, cpcbPm25 / omComparable))
}

/**
 * Mean of the `hours` values ending at `endIndex` (inclusive), skipping gaps: the Open-Meteo value comparable to a
 * CPCB 24-h average (SCIENCE §3.1). Null when there is nothing to average.
 */
export function trailingMean(values: readonly number[], endIndex: number, hours = 24): number | null {
  const window = values.slice(Math.max(0, endIndex - hours + 1), endIndex + 1).filter(v => Number.isFinite(v))
  return window.length ? mean(window) : null
}

/**
 * Adjusted outlook: adj(h) = OM(h) × (1 + (r0 − 1)·e^(−Δh/12)), Δh = hours after now (0 for now and the past),
 * so the CPCB correction fades toward the raw model over ~12 h (SCIENCE §3.2).
 */
export function adjustOutlook(omHourly: readonly number[], r0: number, nowIndex: number): number[] {
  return omHourly.map((v, i) => v * (1 + (r0 - 1) * Math.exp(-Math.max(0, i - nowIndex) / fadeHours)))
}

/**
 * Clean-air windows within [from, to) of a day's hourly PM2.5 (index = IST hour): runs of ≥ 1 h with
 * adj(h) ≤ okLimit, best 2 by mean. If none qualify, the lowest 2-h rolling mean as one "least-bad" window (SCIENCE §3.4).
 */
export function cleanWindows(
  adjusted: readonly number[],
  okLimit: number,
  from: number = windowFrom,
  to: number = windowTo,
): CleanWindow[] {
  const end = Math.min(to, adjusted.length)
  const runs: { start: number; end: number; values: number[] }[] = []
  for (let h = Math.max(0, from); h < end; h++) {
    const value = adjusted[h] ?? NaN
    const last = runs[runs.length - 1]
    if (!(value <= okLimit)) continue
    if (last && last.end === h) {
      last.end = h + 1
      last.values.push(value)
    } else runs.push({ start: h, end: h + 1, values: [value] })
  }
  const window = (start: number, stop: number, values: number[], leastBad: boolean): CleanWindow => ({
    start: hourClock(start),
    end: hourClock(stop),
    meanPm25: Math.round(mean(values)),
    leastBad,
  })
  if (runs.length) {
    return runs
      .map(r => ({ ...r, m: mean(r.values) }))
      .sort((a, b) => a.m - b.m)
      .slice(0, 2)
      .map(r => window(r.start, r.end, r.values, false))
  }
  const width = Math.min(2, end - from)
  let best: { start: number; values: number[]; m: number } | null = null
  for (let h = Math.max(0, from); h + width <= end; h++) {
    const values = adjusted.slice(h, h + width)
    const m = mean(values)
    if (Number.isFinite(m) && (best === null || m < best.m)) best = { start: h, values, m }
  }
  return best ? [window(best.start, best.start + width, best.values, true)] : []
}

/** The `n` hours with the highest PM2.5, in time order (the "worst hours" to keep windows shut). */
export function worstHours(hourly: readonly number[], n = 4): number[] {
  return hourly
    .map((v, h) => ({ v, h }))
    .filter(x => Number.isFinite(x.v))
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map(x => x.h)
    .sort((a, b) => a - b)
}

/** Hour indices → merged 'HH:00-HH:00' ranges, e.g. [7, 8, 9, 20] → ['07:00-10:00', '20:00-21:00']. */
export function hourRanges(hours: readonly number[]): string[] {
  const sorted = [...new Set(hours)].sort((a, b) => a - b)
  const ranges: [number, number][] = []
  for (const h of sorted) {
    const last = ranges[ranges.length - 1]
    if (last && last[1] === h) last[1] = h + 1
    else ranges.push([h, h + 1])
  }
  return ranges.map(([a, b]) => `${hourClock(a)}-${hourClock(b)}`)
}
