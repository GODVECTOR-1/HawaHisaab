'use client'
import { motion, useReducedMotion } from 'motion/react'
import { bandDetails, bands, type Band } from '@/lib/aqi'
export function SkyGradient({
  band,
  improvement = 0,
  neutral = false,
}: {
  band: Band
  improvement?: number
  neutral?: boolean
}) {
  const index = Math.max(0, bands.indexOf(band) - Math.round(Math.max(0, Math.min(1, improvement))))
  const selected = bandDetails[bands[index] ?? band]
  const reduce = useReducedMotion()
  const sky = neutral ? ['var(--sky-neutral-a)', 'var(--sky-neutral-b)', 'var(--sky-neutral-c)'] : selected.sky
  return (
    <motion.div
      aria-hidden="true"
      className="sky-surface fixed inset-0 -z-10"
      initial={false}
      animate={{ '--sky-a': sky[0], '--sky-b': sky[1], '--sky-c': sky[2] } as never}
      transition={{ duration: reduce ? 0 : 1.2 }}
    />
  )
}
