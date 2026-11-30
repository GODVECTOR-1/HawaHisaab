// Cloud Sky — Originkit (supplied by the project owner).
// HawaHisaab changes: no 1200x800 minimum size (it broke phones), DPR capped (1 by default),
// at most ~30 frames a second, one still frame under prefers-reduced-motion, pointer read from the
// window (the sky sits behind the page), and an optional night layer: stars and a moon.

'use client'

import * as React from 'react'
import { useEffect, useRef } from 'react'
import { afterSettle, listen, softwareGl } from '@/lib/ambient'
import { bindFullScreenTriangle, createProgram } from '@/lib/gl'
import { FRAG_SRC, VERT_SRC } from './shaders/cloud-sky'

// ponytail: soft clouds look the same at 1x, and the shader is the heaviest thing on the page;
// raise to 2 if a sharp-sky review ever asks for it.
const DEFAULT_MAX_DPR = 1
const FRAME_MS = 33
const DEFAULT_BACKGROUND = '#0075FF'

// Drift speeds of the cloud layers (cells/sec at Speed 50); the shader-only constants live in shaders/cloud-sky.ts.
const NEAR_DRIFT = 0.055 // cells/sec at Speed 50
const FAR_DRIFT = 0.026
const CIRRUS_DRIFT = 0.014

type RGBA = [number, number, number, number]

/** '#rgb[a]', '#rrggbb[aa]' or 'rgb[a](…)' → RGBA 0–1; `fb` when it cannot be read. */
function parseColor(input: string | undefined, fb: RGBA): RGBA {
  if (!input) return fb
  const str = String(input).trim()
  if (str.charAt(0) === '#') {
    let hex = str.slice(1)
    if (hex.length === 3 || hex.length === 4) {
      const d = (i: number) => hex.charAt(i).repeat(2)
      hex = d(0) + d(1) + d(2) + (hex.length === 4 ? d(3) : '')
    }
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16)
      const g = parseInt(hex.slice(2, 4), 16)
      const b = parseInt(hex.slice(4, 6), 16)
      const a = hex.length >= 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1
      if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return [r / 255, g / 255, b / 255, a]
    }
    return fb
  }
  const m = str.match(/[\d.]+/g)
  if (m && m.length >= 3) {
    const [r = '0', g = '0', b = '0', a] = m
    return [
      Math.min(255, parseFloat(r)) / 255,
      Math.min(255, parseFloat(g)) / 255,
      Math.min(255, parseFloat(b)) / 255,
      a === undefined ? 1 : Math.min(1, parseFloat(a)),
    ]
  }
  return fb
}

function num(v: unknown, fb: number): number {
  return typeof v === 'number' && isFinite(v) ? v : fb
}

function clampN(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

type Clouds = { softness?: number; shadow?: number; cirrus?: number }
export type Sun = { x?: number; y?: number; glow?: string }
type PointerOptions = { parallax?: number; wind?: number; damping?: number }

const CLOUD_DEFAULTS: Required<Clouds> = { softness: 100, shadow: 100, cirrus: 45 }
const SUN_DEFAULTS: Required<Sun> = { x: 78, y: 92, glow: 'rgba(232, 243, 255, 0.9)' }
const POINTER_DEFAULTS: Required<PointerOptions> = { parallax: 100, wind: 100, damping: 20 }

interface CloudSkyProps {
  style?: React.CSSProperties
  width?: number
  height?: number
  background?: string
  baseColor?: string
  accentColor?: string
  density?: number
  speed?: number
  size?: number
  clouds?: Clouds
  sun?: Sun
  pointer?: PointerOptions
  /** Star brightness 0–1 (0 = none). */
  stars?: number
  /** Draw a moon at the sun position, brightness 0–1. */
  moon?: number
  maxDpr?: number
}

/** Props → the sky's live inputs: defaults filled, everything clamped to the range the shader expects. */
function inputsOf(props: CloudSkyProps) {
  const clouds = { ...CLOUD_DEFAULTS, ...props.clouds }
  const sun = { ...SUN_DEFAULTS, ...props.sun }
  const pointer = { ...POINTER_DEFAULTS, ...props.pointer }
  return {
    zenith: parseColor(props.background ?? DEFAULT_BACKGROUND, [0.369, 0.576, 0.824, 1]),
    horizon: parseColor(props.baseColor ?? '#B4D2F0', [0.706, 0.824, 0.941, 1]),
    cloud: parseColor(props.accentColor ?? '#FFFFFF', [1, 1, 1, 1]),
    glow: parseColor(sun.glow, [0.91, 0.953, 1, 0.9]),
    coverage: clampN(num(props.density ?? 100, 55), 0, 100) / 100,
    speed: clampN(num(props.speed ?? 64, 50), 0, 100) / 50,
    size: clampN(num(props.size ?? 130, 100), 20, 300) / 100,
    softness: 4.5 / Math.max(0.15, clampN(num(clouds.softness, 100), 20, 300) / 100),
    shadow: clampN(num(clouds.shadow, 100), 0, 200) / 100,
    cirrus: clampN(num(clouds.cirrus, 45), 0, 100) / 100,
    sunX: clampN(num(sun.x, 78), 0, 100) / 100,
    sunY: clampN(num(sun.y, 92), 0, 100) / 100,
    parallax: clampN(num(pointer.parallax, 100), 0, 300) / 100,
    wind: clampN(num(pointer.wind, 100), 0, 300) / 100,
    damping: clampN(num(pointer.damping, 20), 1, 100),
    stars: clampN(num(props.stars ?? 0, 0), 0, 1),
    moon: clampN(num(props.moon ?? 0, 0), 0, 1),
    maxDpr: clampN(num(props.maxDpr ?? DEFAULT_MAX_DPR, 1), 1, 2),
  }
}
type Inputs = ReturnType<typeof inputsOf>

/** Sizes the drawing buffer to the CSS size at a capped device-pixel ratio; returns that ratio. */
function fitCanvas(canvas: HTMLCanvasElement, fixed: { w: number; h: number }, maxDpr: number) {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr)
  const width = Math.max(1, Math.round((fixed.w || canvas.clientWidth || 1200) * dpr))
  const height = Math.max(1, Math.round((fixed.h || canvas.clientHeight || 800) * dpr))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  return dpr
}

type Pointer = { x: number; y: number; inside: boolean }
/** Where the cloud layers have drifted to, and how far the sky leans toward the pointer. */
type Drift = { nearX: number; farX: number; cirrusX: number; leanX: number; leanY: number }

/** Leans toward the pointer (damped) and moves each layer by its drift speed, faster in a pointer gust. */
function stepDrift(d: Drift, v: Inputs, pointer: Pointer, dt: number) {
  const k = 1 - Math.exp(-v.damping * 0.12 * dt)
  d.leanX += ((pointer.inside ? pointer.x : 0) - d.leanX) * k
  d.leanY += ((pointer.inside ? pointer.y : 0) - d.leanY) * k
  const rate = v.speed * (1 + d.leanX * v.wind)
  d.nearX = (d.nearX - NEAR_DRIFT * rate * dt) % 1000
  d.farX = (d.farX - FAR_DRIFT * rate * dt) % 1000
  d.cirrusX = (d.cirrusX - CIRRUS_DRIFT * rate * dt) % 1000
}

type Uniform = (name: string) => WebGLUniformLocation | null

/** Uploads this frame's uniforms and draws the full-screen triangle. */
function drawSky(gl: WebGLRenderingContext, u: Uniform, v: Inputs, d: Drift, now: number, dpr: number) {
  const { width, height } = gl.canvas
  gl.viewport(0, 0, width, height)
  gl.uniform2f(u('uRes'), width, height)
  gl.uniform1f(u('uNearX'), d.nearX)
  gl.uniform1f(u('uFarX'), d.farX)
  gl.uniform1f(u('uCirrusX'), d.cirrusX)
  gl.uniform1f(u('uCoverage'), v.coverage)
  gl.uniform1f(u('uSize'), v.size)
  gl.uniform1f(u('uSoftness'), v.softness)
  gl.uniform1f(u('uShadow'), v.shadow)
  gl.uniform1f(u('uCirrus'), v.cirrus)
  gl.uniform2f(u('uSun'), v.sunX, v.sunY)
  gl.uniform2f(u('uParallax'), -d.leanX * v.parallax * 0.07, -d.leanY * v.parallax * 0.05)
  gl.uniform3f(u('uZenith'), v.zenith[0], v.zenith[1], v.zenith[2])
  gl.uniform3f(u('uHorizon'), v.horizon[0], v.horizon[1], v.horizon[2])
  gl.uniform3f(u('uCloud'), v.cloud[0], v.cloud[1], v.cloud[2])
  gl.uniform4f(u('uGlow'), ...v.glow)
  gl.uniform1f(u('uStars'), v.stars)
  gl.uniform1f(u('uMoon'), v.moon)
  gl.uniform1f(u('uTime'), (now / 1000) % 1000)
  gl.uniform1f(u('uDpr'), dpr)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

export function CloudSky(props: CloudSkyProps) {
  const { style, background = DEFAULT_BACKGROUND, width, height } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sizeRef = useRef({ w: 0, h: 0 })
  // Every live input is read from a ref inside the loop, so a weather change never rebuilds the GL context.
  const inputs = inputsOf(props)
  const vRef = useRef(inputs)
  // Refs are written after render (React's rules), and before the effects below read them: effects run in order.
  useEffect(() => {
    sizeRef.current = { w: num(width, 0), h: num(height, 0) }
    vRef.current = inputs
  })

  const ptrRef = useRef<Pointer>({ x: 0, y: 0, inside: false })
  const redrawRef = useRef<() => void>(() => {})

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false })
    if (!gl) return // the parent's CSS gradient stays visible

    const prog = createProgram(gl, VERT_SRC, FRAG_SRC, 'CloudSky')
    if (!prog) return
    gl.useProgram(prog)
    bindFullScreenTriangle(gl, prog, 'a_pos')
    const locs: Record<string, WebGLUniformLocation | null> = {}
    const u: Uniform = name => (locs[name] ??= gl.getUniformLocation(prog, name))

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const drift: Drift = { nearX: 0, farX: 0, cirrusX: 0, leanX: 0, leanY: 0 }
    let raf = 0
    let last = performance.now()
    let lastDraw = 0

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const v = vRef.current
      stepDrift(drift, v, ptrRef.current, dt)
      drawSky(gl, u, v, drift, now, fitCanvas(canvas, sizeRef.current, v.maxDpr))
    }
    const loop = (now: number) => {
      if (now - lastDraw >= FRAME_MS) {
        draw(now)
        lastDraw = now
      }
      raf = requestAnimationFrame(loop)
    }
    // Reduced motion, or no GPU (software WebGL): one still frame, redrawn only when the weather or the size changes.
    // Otherwise the first frame at once and the loop once the page has settled (lib/ambient).
    let disposed = false
    const still = softwareGl(gl)
    const start = () => {
      cancelAnimationFrame(raf)
      last = performance.now()
      draw(last)
      if (motion.matches || still) return
      void afterSettle().then(() => {
        if (disposed || motion.matches) return
        cancelAnimationFrame(raf)
        raf = requestAnimationFrame(loop)
      })
    }
    const redraw = () => {
      if (motion.matches || still) draw(performance.now())
    }
    redrawRef.current = redraw

    const onLeave = () => {
      ptrRef.current.inside = false
    }
    // The sky sits behind the page, so its own pointer events never fire: read the window instead.
    const cleanups = [
      listen<PointerEvent>(window, 'pointermove', e => {
        const r = canvas.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0) return
        ptrRef.current = {
          x: ((e.clientX - r.left) / r.width) * 2 - 1,
          y: 1 - ((e.clientY - r.top) / r.height) * 2,
          inside: true,
        }
      }),
      listen(document.documentElement, 'pointerleave', onLeave),
      listen(window, 'blur', onLeave),
      listen(motion, 'change', start),
      listen(window, 'resize', redraw),
    ]
    start()

    // Never loseContext(): StrictMode's mount -> cleanup -> mount would reuse a force-lost one.
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      for (const off of cleanups) off()
    }
  }, [])

  // A still (reduced-motion) sky still has to follow a weather change.
  useEffect(() => {
    redrawRef.current()
  })

  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        background,
        isolation: 'isolate',
        width: typeof width === 'number' && width > 0 ? width : '100%',
        height: typeof height === 'number' && height > 0 ? height : '100%',
        ...style,
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  )
}
