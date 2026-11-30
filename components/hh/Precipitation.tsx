'use client'
import { useEffect, useRef } from 'react'
import type { Precip } from '@/lib/weather'

/** Rain streaks, snowflakes, or rain plus distant lightning, drawn over the sky. Still frame under reduced motion. */
export function Precipitation({ precip, windKmh = 0 }: { precip: Precip; windKmh?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Primitives, not the object: the parent builds a new precip object every render.
  const kind = precip?.kind ?? null
  const intensity = precip?.intensity ?? 0
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !kind) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const snow = kind === 'snow'
    const count = Math.round((snow ? 70 : 90) + (snow ? 110 : 230) * intensity)
    const slant = Math.max(-0.35, Math.min(0.35, windKmh / 80)) // horizontal px per vertical px
    let w = 0,
      h = 0
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = innerWidth
      h = innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const drops = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      len: 10 + Math.random() * 14,
      speed: snow ? 25 + Math.random() * 45 : 650 + Math.random() * 450,
      r: 1 + Math.random() * 2.2,
      phase: Math.random() * 6.28,
      alpha: snow ? 0.55 + Math.random() * 0.4 : 0.22 + Math.random() * 0.3,
    }))
    let raf = 0,
      last = performance.now(),
      flash = 0,
      nextFlash = last + 3000 + Math.random() * 4000

    const paint = (now: number, dt: number) => {
      ctx.clearRect(0, 0, w, h)
      ctx.lineCap = 'round'
      for (const d of drops) {
        if (snow) {
          d.y += d.speed * dt
          d.x += Math.sin(now / 900 + d.phase) * 12 * dt + slant * d.speed * dt
          ctx.beginPath()
          ctx.arc(d.x, d.y, d.r, 0, 6.283)
          ctx.fillStyle = `rgba(255,255,255,${d.alpha})`
          ctx.fill()
        } else {
          d.y += d.speed * dt
          d.x += slant * d.speed * dt
          ctx.beginPath()
          ctx.moveTo(d.x, d.y)
          ctx.lineTo(d.x - slant * d.len, d.y - d.len)
          ctx.strokeStyle = `rgba(205,220,238,${d.alpha})`
          ctx.lineWidth = 1.1
          ctx.stroke()
        }
        if (d.y - d.len > h) {
          d.y = -d.len
          d.x = Math.random() * (w + 80) - 40
        }
        if (d.x > w + 40) d.x = -40
        else if (d.x < -40) d.x = w + 40
      }
      // Lightning: one soft flash every 4-9 s, never more than one a second (WCAG 2.3.1), never under reduced motion.
      if (kind === 'storm' && !motion.matches) {
        if (now > nextFlash) {
          flash = 1
          nextFlash = now + 4000 + Math.random() * 5000
        }
        if (flash > 0) {
          ctx.fillStyle = `rgba(230,235,255,${0.32 * flash})`
          ctx.fillRect(0, 0, w, h)
          flash = Math.max(0, flash - dt * 2.6)
        }
      }
    }
    const loop = (now: number) => {
      paint(now, Math.min(0.05, (now - last) / 1000))
      last = now
      raf = requestAnimationFrame(loop)
    }
    const start = () => {
      cancelAnimationFrame(raf)
      if (motion.matches) paint(performance.now(), 0)
      else {
        last = performance.now()
        raf = requestAnimationFrame(loop)
      }
    }
    const onResize = () => {
      resize()
      if (motion.matches) paint(performance.now(), 0)
    }
    start()
    window.addEventListener('resize', onResize)
    motion.addEventListener('change', start)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', onResize)
      motion.removeEventListener('change', start)
    }
  }, [kind, intensity, windKmh])
  if (!kind) return null
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />
}
