'use client'
// SoftAurora (supplied by the project owner), ported to TypeScript. Behaviour is unchanged:
// a two-layer aurora band that drifts, bends toward the pointer and sends a light pulse out from
// every click or tap; one still frame under prefers-reduced-motion (no drift, bend or pulses). WebGL2 only: without
// it the canvas stays transparent and the page background shows.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './SoftAurora.css'

import { afterSettle, listen, softwareGl } from '@/lib/ambient'
import { createProgram } from '@/lib/gl'
import { FRAGMENT, MAX_PULSES, VERTEX } from './shaders/soft-aurora'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
/** Smootherstep on 0–1: eases the pulses and the intro in and out. */
const smoother = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

type RGB = [number, number, number]
/** '#rgb', '#rrggbb' or 'rgb(…)' → RGB 0–1, or null when it is none of these. */
const parseColor = (value: string): RGB | null => {
  const text = String(value || '').trim()
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
  if (hex) {
    const digits = hex[1] ?? ''
    const full = digits.length === 3 ? digits.replace(/./g, digit => digit + digit) : digits
    return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16) / 255) as RGB
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text)
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map(channel => clamp(parseFloat(channel ?? '0') / 255, 0, 1)) as RGB
  return null
}

/** The linked program and every active uniform's location by name. */
const link = (gl: WebGL2RenderingContext) => {
  const program = createProgram(gl, VERTEX, FRAGMENT, 'SoftAurora')
  if (!program) return null
  const uniforms: Record<string, WebGLUniformLocation | null> = {}
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(program, index)
    if (info) uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name)
  }
  return { program, uniforms }
}
type Shader = NonNullable<ReturnType<typeof link>>

type SoftAuroraProps = {
  speed?: number
  scale?: number
  brightness?: number
  color1?: string
  color2?: string
  noiseFrequency?: number
  noiseAmplitude?: number
  bandHeight?: number
  bandSpread?: number
  octaveDecay?: number
  layerOffset?: number
  colorSpeed?: number
  spectrum?: number
  tilt?: number
  enableMouseInteraction?: boolean
  mouseInfluence?: number
  clickPulse?: boolean
  intro?: boolean
  lightMode?: boolean
  opacity?: number
  className?: string
  style?: CSSProperties
}

/** Props → shader-ready settings: defaults filled, values clamped, colours as RGB 0–1, tilt in radians. */
function settingsOf(p: SoftAuroraProps) {
  return {
    speed: Math.max(0, p.speed ?? 0.6),
    scale: Math.max(0.01, p.scale ?? 1.5),
    brightness: Math.max(0, p.brightness ?? 1),
    color1: parseColor(p.color1 ?? '#f7f7f7') || ([0.969, 0.969, 0.969] as RGB),
    color2: parseColor(p.color2 ?? '#e100ff') || ([0.882, 0, 1] as RGB),
    noiseFrequency: Math.max(0.01, p.noiseFrequency ?? 2.5),
    noiseAmplitude: Math.max(0, p.noiseAmplitude ?? 1),
    bandHeight: p.bandHeight ?? 0.5,
    bandSpread: Math.max(0, p.bandSpread ?? 1),
    octaveDecay: Math.max(0, p.octaveDecay ?? 0.1),
    layerOffset: p.layerOffset ?? 0,
    colorSpeed: p.colorSpeed ?? 1,
    spectrum: clamp(p.spectrum ?? 1, 0, 1),
    tilt: (clamp(p.tilt ?? 0, -90, 90) * Math.PI) / 180,
    mouse: p.enableMouseInteraction ?? true,
    influence: Math.max(0, p.mouseInfluence ?? 0.25),
    clickPulse: p.clickPulse ?? true,
    intro: p.intro ?? true,
    light: p.lightMode ?? false,
    opacity: clamp(p.opacity ?? 1, 0, 1),
  }
}
type Settings = ReturnType<typeof settingsOf>

/** Sizes the canvas below CSS resolution (finer noise needs more pixels); returns the CSS size. */
function fitCanvas(canvas: HTMLCanvasElement, container: HTMLElement, s: Settings) {
  const rect = container.getBoundingClientRect()
  const width = Math.max(1, rect.width)
  const height = Math.max(1, rect.height)
  const ratio = clamp(0.35 + 0.04 * s.noiseFrequency * s.scale, 0.5, 1)
  const pixelsWide = Math.max(1, Math.round(width * ratio))
  const pixelsHigh = Math.max(1, Math.round(height * ratio))
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide
    canvas.height = pixelsHigh
  }
  return { width, height }
}

type Pointer = { x: number; y: number; inside: boolean }
type Mouse = { x: number; y: number; presence: number }

/** The pointer in the container's 0–1 space (y up), and whether it is over the container. */
function pointerIn(event: PointerEvent, container: HTMLElement): Pointer {
  const rect = container.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / Math.max(1, rect.width),
    y: 1 - (event.clientY - rect.top) / Math.max(1, rect.height),
    inside:
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom,
  }
}

/** Pointer input, read on the window (the aurora sits behind the page): the cursor, and `onTap` per click or tap. */
function listenToPointer(container: HTMLElement, pointer: Pointer, onTap: (spot: Pointer) => void, wake: () => void) {
  const onLeave = () => {
    pointer.inside = false
    wake()
  }
  const passive = { passive: true }
  return [
    listen<PointerEvent>(
      window,
      'pointermove',
      event => {
        Object.assign(pointer, pointerIn(event, container))
        wake()
      },
      passive,
    ),
    listen<PointerEvent>(
      window,
      'pointerdown',
      event => {
        const spot = pointerIn(event, container)
        if (spot.inside) onTap(spot)
      },
      passive,
    ),
    ...(['pointerup', 'pointercancel'] as const).map(type =>
      listen<PointerEvent>(window, type, event => event.pointerType !== 'mouse' && onLeave(), passive),
    ),
    listen(document.documentElement, 'pointerleave', onLeave),
  ]
}

/** Eases the shader's cursor toward the pointer (or back to the centre); true while it is still moving. */
function followPointer(mouse: Mouse, pointer: Pointer, tracking: boolean, dt: number) {
  const target = { x: tracking ? pointer.x : 0.5, y: tracking ? pointer.y : 0.5, presence: tracking ? 1 : 0 }
  const follow = 1 - Math.exp(-dt / 0.325)
  mouse.x += (target.x - mouse.x) * follow
  mouse.y += (target.y - mouse.y) * follow
  mouse.presence += (target.presence - mouse.presence) * (1 - Math.exp(-dt / (tracking ? 0.45 : 0.8)))
  return (
    Math.abs(mouse.x - target.x) > 1e-4 ||
    Math.abs(mouse.y - target.y) > 1e-4 ||
    Math.abs(target.presence - mouse.presence) > 1e-3
  )
}

type Pulse = { x: number; y: number; age: number }
const PULSE_RISE = 0.18 // seconds to full brightness
const PULSE_LIFE = 2.6 // seconds until a pulse is gone

/** Ages the click pulses, drops spent ones, and packs [x, y, strength, age] per pulse for the shader. */
function stepPulses(pulses: Pulse[], data: Float32Array, dt: number) {
  for (let index = pulses.length - 1; index >= 0; index--) {
    const pulse = pulses[index]
    if (!pulse) continue
    pulse.age += dt
    if (pulse.age >= PULSE_LIFE) pulses.splice(index, 1)
  }
  data.fill(0)
  pulses.forEach((pulse, index) => {
    data[index * 4] = pulse.x
    data[index * 4 + 1] = pulse.y
    data[index * 4 + 2] =
      smoother(pulse.age / PULSE_RISE) * (1 - smoother((pulse.age - PULSE_RISE) / (PULSE_LIFE - PULSE_RISE)))
    data[index * 4 + 3] = pulse.age
  })
}

type Frame = { flow: number; hue: number; opening: number; mouse: Mouse; pulses: Float32Array; aspect: number }

/** Uploads every uniform for this frame and draws the full-screen triangle. */
function draw(gl: WebGL2RenderingContext, shader: Shader, vao: WebGLVertexArrayObject | null, s: Settings, f: Frame) {
  const { width, height } = gl.canvas
  const eased = 1 - Math.pow(1 - f.opening, 3)
  const strength = Math.min(1, s.influence * 4) * f.mouse.presence
  const shift = s.mouse ? s.influence : 0
  const u = (name: string) => shader.uniforms[name] ?? null
  gl.viewport(0, 0, width, height)
  gl.clearColor(0, 0, 0, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.useProgram(shader.program)
  gl.bindVertexArray(vao)
  gl.uniform2f(u('uResolution'), width, height)
  gl.uniform1f(u('uFlow'), f.flow)
  gl.uniform1f(u('uHue'), f.hue)
  gl.uniform1f(u('uScale'), s.scale)
  gl.uniform1f(u('uBrightness'), s.brightness)
  gl.uniform3f(u('uColor1'), ...s.color1)
  gl.uniform3f(u('uColor2'), ...s.color2)
  gl.uniform1f(u('uNoiseFreq'), s.noiseFrequency)
  gl.uniform1f(u('uNoiseAmp'), s.noiseAmplitude)
  gl.uniform1f(u('uBandHeight'), s.bandHeight)
  gl.uniform1f(u('uBandSpread'), s.bandSpread)
  gl.uniform1f(u('uOctaveDecay'), s.octaveDecay)
  gl.uniform1f(u('uLayerOffset'), s.layerOffset)
  gl.uniform2f(u('uShift'), (f.mouse.x - 0.5) * shift, (f.mouse.y - 0.5) * shift)
  gl.uniform4f(u('uCursor'), f.mouse.x * f.aspect, f.mouse.y, strength, 0)
  gl.uniform4fv(u('uPulses'), f.pulses)
  gl.uniform1f(u('uSpectrum'), s.spectrum)
  gl.uniform1f(u('uTilt'), s.tilt)
  gl.uniform3f(u('uIntro'), smoother(f.opening / 0.7), 1 + 3 * (1 - eased) * (1 - eased), 0.25 + 0.75 * eased)
  gl.uniform1f(u('uLightMode'), s.light ? 1 : 0)
  gl.uniform1f(u('uOpacity'), s.opacity)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

const SoftAurora = (props: SoftAuroraProps) => {
  const { className = '', style } = props
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wakeRef = useRef<(() => void) | null>(null)
  const [generation, setGeneration] = useState(0)
  const settings = settingsOf(props)
  const settingsRef = useRef(settings)

  // Declared before the render-loop effect, so the loop always reads this render's settings.
  useEffect(() => {
    settingsRef.current = settings
    wakeRef.current?.()
  })

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
    const shader = gl ? link(gl) : null
    if (!gl || !shader) return

    // Reduced motion, or no GPU (software WebGL): one still frame.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || softwareGl(gl)
    const vao = gl.createVertexArray()
    const size = { width: 1, height: 1 }
    const pointer: Pointer = { x: 0.5, y: 0.5, inside: false }
    const pulses: Pulse[] = []
    const f: Frame = {
      flow: 0,
      hue: 0,
      opening: settingsRef.current.intro && !reduced && generation === 0 ? 0 : 1,
      mouse: { x: 0.5, y: 0.5, presence: 0 },
      pulses: new Float32Array(MAX_PULSES * 4),
      aspect: 1,
    }
    let raf = 0
    let last = 0
    let visible = true
    let pageVisible = document.visibilityState !== 'hidden'
    let lost = false
    // The first frame draws at once; drifting waits until the page has settled (lib/ambient).
    let settled = false
    let resizePending = false

    const frame = (now: number) => {
      raf = 0
      if (resizePending) {
        resizePending = false
        Object.assign(size, fitCanvas(canvas, container, settingsRef.current))
      }
      if (lost) return
      const s = settingsRef.current
      const dt = clamp((now - last) / 1000 || 0, 0, 0.05)
      last = Math.max(last, now)
      const pace = reduced ? 0 : 1
      f.flow += dt * s.speed * pace
      f.hue += dt * s.speed * s.colorSpeed * pace
      if (f.opening < 1) f.opening = Math.min(1, f.opening + dt / 2)
      const moving = followPointer(f.mouse, pointer, s.mouse && pointer.inside, dt)
      stepPulses(pulses, f.pulses, dt)
      f.aspect = size.width / size.height
      draw(gl, shader, vao, s, f)
      const busy = !reduced && settled && (s.speed > 0 || f.opening < 1 || moving || pulses.length > 0)
      if (busy && visible && pageVisible) raf = requestAnimationFrame(frame)
    }
    const wake = () => {
      if (raf || lost || !visible || !pageVisible) return
      last = performance.now()
      raf = requestAnimationFrame(frame)
    }
    const resize = () => {
      resizePending = true
      wake()
    }
    wakeRef.current = resize

    const pulse = (spot: Pointer) => {
      if (!settingsRef.current.clickPulse) return
      pulses.push({ x: spot.x * (size.width / size.height), y: spot.y, age: 0 })
      if (pulses.length > MAX_PULSES) pulses.shift()
      wake()
    }
    const cleanups = [
      // Reduced motion: no bend and no pulses, so no pointer input at all.
      ...(reduced ? [] : listenToPointer(container, pointer, pulse, wake)),
      listen(document, 'visibilitychange', () => {
        pageVisible = document.visibilityState !== 'hidden'
        wake()
      }),
      listen(canvas, 'webglcontextlost', event => {
        event.preventDefault()
        lost = true
        cancelAnimationFrame(raf)
        raf = 0
      }),
      listen(canvas, 'webglcontextrestored', () => setGeneration(value => value + 1)),
    ]
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(container)
    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting)
      wake()
    })
    intersection.observe(container)

    resize()
    let disposed = false
    void afterSettle().then(() => {
      if (disposed) return
      settled = true
      wake()
    })

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      wakeRef.current = null
      resizeObserver.disconnect()
      intersection.disconnect()
      for (const off of cleanups) off()
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao)
        gl.deleteProgram(shader.program)
      }
    }
  }, [generation])

  return (
    <div ref={containerRef} className={`soft-aurora${className ? ` ${className}` : ''}`} style={style}>
      <canvas ref={canvasRef} className="soft-aurora__canvas" aria-hidden="true" />
    </div>
  )
}

export default SoftAurora
