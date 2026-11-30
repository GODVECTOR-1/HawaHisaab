import { Leaf, Smile, Meh, Frown, TriangleAlert, OctagonAlert, type LucideIcon } from 'lucide-react'
import { Band } from './core/schemas'

// Display only (fill, text colour, icon, sky per band); band maths lives in lib/core/aqi.ts.
export type { Band }
export const bands: Band[] = [...Band.options]
export const bandDetails: Record<
  Band,
  { fill: string; foreground: string; icon: LucideIcon; sky: [string, string, string] }
> = {
  good: { fill: '#16A34A', foreground: '#fff', icon: Leaf, sky: ['#7DD3FC', '#A7F3D0', '#F0FDFA'] },
  satisfactory: { fill: '#84CC16', foreground: '#1A2E05', icon: Smile, sky: ['#BAE6FD', '#D9F99D', '#F7FEE7'] },
  moderate: { fill: '#FACC15', foreground: '#422006', icon: Meh, sky: ['#FDE68A', '#FEF3C7', '#F5F5F4'] },
  poor: { fill: '#F97316', foreground: '#431407', icon: Frown, sky: ['#FDBA74', '#FED7AA', '#E7E5E4'] },
  very_poor: { fill: '#DC2626', foreground: '#fff', icon: TriangleAlert, sky: ['#FCA5A5', '#D6D3D1', '#A8A29E'] },
  severe: { fill: '#991B1B', foreground: '#fff', icon: OctagonAlert, sky: ['#9F1239', '#78716C', '#44403C'] },
}
