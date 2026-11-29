import { Leaf, Smile, Meh, Frown, TriangleAlert, OctagonAlert, type LucideIcon } from 'lucide-react'
export type Band = 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very_poor' | 'severe'
export const bands: Band[] = ['good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe']
export const bandDetails: Record<Band, { fill: string; foreground: string; icon: LucideIcon; sky: [string, string, string] }> = {
 good: { fill: '#16A34A', foreground: '#fff', icon: Leaf, sky: ['#7DD3FC','#A7F3D0','#F0FDFA'] },
 satisfactory: { fill: '#84CC16', foreground: '#1A2E05', icon: Smile, sky: ['#BAE6FD','#D9F99D','#F7FEE7'] },
 moderate: { fill: '#FACC15', foreground: '#422006', icon: Meh, sky: ['#FDE68A','#FEF3C7','#F5F5F4'] },
 poor: { fill: '#F97316', foreground: '#431407', icon: Frown, sky: ['#FDBA74','#FED7AA','#E7E5E4'] },
 very_poor: { fill: '#DC2626', foreground: '#fff', icon: TriangleAlert, sky: ['#FCA5A5','#D6D3D1','#A8A29E'] },
 severe: { fill: '#991B1B', foreground: '#fff', icon: OctagonAlert, sky: ['#9F1239','#78716C','#44403C'] },
}

// ponytail: mock-only band lookup; lib/core/aqi.ts (AG-5) replaces it with the full CPCB sub-index maths.
const pick = (value: number, upperBounds: number[]): Band => bands[Math.max(0, upperBounds.findIndex(bound => value <= bound)) + (value > upperBounds[upperBounds.length - 1] ? upperBounds.length : 0)]
/** CPCB NAQI bands: 0–50, 51–100, 101–200, 201–300, 301–400, 401–500. */
export const aqiBand = (aqi: number) => pick(aqi, [50, 100, 200, 300, 400])
/** CPCB 24-h PM2.5 breakpoints in µg/m³: 0–30, 31–60, 61–90, 91–120, 121–250, >250. */
export const pm25Band = (pm25: number) => pick(pm25, [30, 60, 90, 120, 250])
