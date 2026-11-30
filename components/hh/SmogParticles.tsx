'use client'
import { useEffect, useRef } from 'react'
export function SmogParticles({ pm25 }: { pm25: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    let frame = 0
    let visible = !document.hidden
    let reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const count = Math.min(120, Math.max(0, Math.round(pm25 * 1.2)))
    const particles = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 2 + 0.5,
      speed: Math.random() * 0.00012 + 0.00004,
      alpha: Math.random() * 0.18 + 0.035,
    }))
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = innerWidth * dpr
      canvas.height = innerHeight * dpr
      canvas.style.width = `${innerWidth}px`
      canvas.style.height = `${innerHeight}px`
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const draw = () => {
      if (!visible || reducedMotion) return
      context.clearRect(0, 0, innerWidth, innerHeight)
      particles.forEach(p => {
        p.y -= p.speed
        if (p.y < 0) p.y = 1
        context.beginPath()
        context.arc(p.x * innerWidth, p.y * innerHeight, p.r, 0, Math.PI * 2)
        context.fillStyle = `rgba(255,255,255,${p.alpha})`
        context.fill()
      })
      frame = requestAnimationFrame(draw)
    }
    const visibility = () => {
      visible = !document.hidden
      cancelAnimationFrame(frame)
      if (visible) draw()
    }
    const motionPreference = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches
      cancelAnimationFrame(frame)
      if (visible) draw()
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    resize()
    draw()
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', visibility)
    media.addEventListener('change', motionPreference)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', visibility)
      media.removeEventListener('change', motionPreference)
    }
  }, [pm25])
  return (
    <canvas ref={ref} aria-hidden="true" className="smog-particles pointer-events-none fixed inset-0 -z-0 opacity-70" />
  )
}
