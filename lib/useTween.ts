'use client'
import { useEffect, useRef, useState } from 'react'

/** Eases a number to its new value over `ms`; jumps straight there under prefers-reduced-motion. */
export function useTween(target: number, ms = 600) {
  const [shown, setShown] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    const from = current.current
    if (from === target) return
    // Reduced motion: the first frame lands on the target.
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const p = reduce ? 1 : Math.min(1, (now - start) / ms)
      current.current = from + (target - from) * (1 - Math.pow(1 - p, 3))
      setShown(current.current)
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, ms])
  return shown
}
