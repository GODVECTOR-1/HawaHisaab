'use client'
// SoftAurora (supplied by the project owner), ported to TypeScript. Behaviour is unchanged:
// a two-layer aurora band that drifts, bends toward the pointer and sends a light pulse out from
// every click or tap; one still frame under prefers-reduced-motion (no drift, bend or pulses). WebGL2 only: without
// it the canvas stays transparent and the page background shows.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './SoftAurora.css'

import { afterSettle, softwareGl } from '@/lib/ambient'
import { FRAGMENT, MAX_PULSES, VERTEX } from './shaders/soft-aurora'

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const parseColor = (value: string): [number, number, number] | null => {
  const text = String(value || '').trim()
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text)
  if (hex) {
    const digits = hex[1] ?? ''
    const full = digits.length === 3 ? digits.replace(/./g, digit => digit + digit) : digits
    return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16) / 255) as [number, number, number]
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text)
  if (rgb)
    return [rgb[1], rgb[2], rgb[3]].map(channel => clamp(parseFloat(channel ?? '0') / 255, 0, 1)) as [
      number,
      number,
      number,
    ]
  return null
}

const compile = (gl: WebGL2RenderingContext, type: number, source: string) => {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader))
    gl.deleteShader(shader)
    return null
  }
  return shader
}

const link = (gl: WebGL2RenderingContext) => {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  const program = vertex && fragment ? gl.createProgram() : null
  if (!vertex || !fragment || !program) {
    if (vertex) gl.deleteShader(vertex)
    if (fragment) gl.deleteShader(fragment)
    return null
  }
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program))
    gl.deleteProgram(program)
    return null
  }
  const uniforms: Record<string, WebGLUniformLocation | null> = {}
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
  for (let index = 0; index < count; index++) {
    const info = gl.getActiveUniform(program, index)
    if (info) uniforms[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, info.name)
  }
  return { program, uniforms }
}

const smoother = (t: number) => {
  const x = clamp(t, 0, 1)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

export type SoftAuroraProps = {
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

const SoftAurora = ({
  speed = 0.6,
  scale = 1.5,
  brightness = 1.0,
  color1 = '#f7f7f7',
  color2 = '#e100ff',
  noiseFrequency = 2.5,
  noiseAmplitude = 1.0,
  bandHeight = 0.5,
  bandSpread = 1.0,
  octaveDecay = 0.1,
  layerOffset = 0,
  colorSpeed = 1.0,
  spectrum = 1,
  tilt = 0,
  enableMouseInteraction = true,
  mouseInfluence = 0.25,
  clickPulse = true,
  intro = true,
  lightMode = false,
  opacity = 1,
  className = '',
  style,
}: SoftAuroraProps) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wakeRef = useRef<(() => void) | null>(null)
  const [generation, setGeneration] = useState(0)

  const settings = {
    speed: Math.max(0, speed),
    scale: Math.max(0.01, scale),
    brightness: Math.max(0, brightness),
    color1: parseColor(color1) || [0.969, 0.969, 0.969],
    color2: parseColor(color2) || [0.882, 0, 1],
    noiseFrequency: Math.max(0.01, noiseFrequency),
    noiseAmplitude: Math.max(0, noiseAmplitude),
    bandHeight,
    bandSpread: Math.max(0, bandSpread),
    octaveDecay: Math.max(0, octaveDecay),
    layerOffset,
    colorSpeed,
    spectrum: clamp(spectrum, 0, 1),
    tilt: (clamp(tilt, -90, 90) * Math.PI) / 180,
    mouse: enableMouseInteraction,
    influence: Math.max(0, mouseInfluence),
    clickPulse,
    intro,
    light: lightMode,
    opacity: clamp(opacity, 0, 1),
  }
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
    const pointer = { x: 0.5, y: 0.5, inside: false }
    const mouse = { x: 0.5, y: 0.5, presence: 0 }
    const pulses: { x: number; y: number; age: number }[] = []
    const pulseData = new Float32Array(MAX_PULSES * 4)
    let flow = 0
    let hue = 0
    let opening = settingsRef.current.intro && !reduced && generation === 0 ? 0 : 1
    let raf = 0
    let last = 0
    let visible = true
    let pageVisible = document.visibilityState !== 'hidden'
    let lost = false
    // The first frame draws at once; drifting waits until the page has settled (lib/ambient).
    let settled = false

    let resizePending = false
    const applyResize = () => {
      const s = settingsRef.current
      const rect = container.getBoundingClientRect()
      const cssWidth = Math.max(1, rect.width)
      const cssHeight = Math.max(1, rect.height)
      const ratio = clamp(0.35 + 0.04 * s.noiseFrequency * s.scale, 0.5, 1)
      const width = Math.max(1, Math.round(cssWidth * ratio))
      const height = Math.max(1, Math.round(cssHeight * ratio))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      size.width = cssWidth
      size.height = cssHeight
    }

    const frame = (now: number) => {
      raf = 0
      if (resizePending) {
        resizePending = false
        applyResize()
      }
      if (lost) return
      const s = settingsRef.current
      const dt = clamp((now - last) / 1000 || 0, 0, 0.05)
      last = Math.max(last, now)
      const pace = reduced ? 0 : 1
      flow += dt * s.speed * pace
      hue += dt * s.speed * s.colorSpeed * pace
      if (opening < 1) opening = Math.min(1, opening + dt / 2)

      const tracking = s.mouse && pointer.inside
      const follow = 1 - Math.exp(-dt / 0.325)
      mouse.x += ((tracking ? pointer.x : 0.5) - mouse.x) * follow
      mouse.y += ((tracking ? pointer.y : 0.5) - mouse.y) * follow
      mouse.presence += ((tracking ? 1 : 0) - mouse.presence) * (1 - Math.exp(-dt / (tracking ? 0.45 : 0.8)))

      for (let index = pulses.length - 1; index >= 0; index--) {
        const pulse = pulses[index]
        if (!pulse) continue
        pulse.age += dt
        if (pulse.age >= 2.6) pulses.splice(index, 1)
      }
      pulseData.fill(0)
      pulses.forEach((pulse, index) => {
        pulseData[index * 4] = pulse.x
        pulseData[index * 4 + 1] = pulse.y
        pulseData[index * 4 + 2] = smoother(pulse.age / 0.18) * (1 - smoother((pulse.age - 0.18) / 2.42))
        pulseData[index * 4 + 3] = pulse.age
      })

      const eased = 1 - Math.pow(1 - opening, 3)
      const aspect = size.width / size.height
      const strength = Math.min(1, s.influence * 4) * mouse.presence
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(shader.program)
      gl.bindVertexArray(vao)
      const u = (name: string) => shader.uniforms[name] ?? null
      gl.uniform2f(u('uResolution'), canvas.width, canvas.height)
      gl.uniform1f(u('uFlow'), flow)
      gl.uniform1f(u('uHue'), hue)
      gl.uniform1f(u('uScale'), s.scale)
      gl.uniform1f(u('uBrightness'), s.brightness)
      gl.uniform3f(u('uColor1'), s.color1[0], s.color1[1], s.color1[2])
      gl.uniform3f(u('uColor2'), s.color2[0], s.color2[1], s.color2[2])
      gl.uniform1f(u('uNoiseFreq'), s.noiseFrequency)
      gl.uniform1f(u('uNoiseAmp'), s.noiseAmplitude)
      gl.uniform1f(u('uBandHeight'), s.bandHeight)
      gl.uniform1f(u('uBandSpread'), s.bandSpread)
      gl.uniform1f(u('uOctaveDecay'), s.octaveDecay)
      gl.uniform1f(u('uLayerOffset'), s.layerOffset)
      gl.uniform2f(
        u('uShift'),
        (mouse.x - 0.5) * s.influence * (s.mouse ? 1 : 0),
        (mouse.y - 0.5) * s.influence * (s.mouse ? 1 : 0),
      )
      gl.uniform4f(u('uCursor'), mouse.x * aspect, mouse.y, strength, 0)
      gl.uniform4fv(u('uPulses'), pulseData)
      gl.uniform1f(u('uSpectrum'), s.spectrum)
      gl.uniform1f(u('uTilt'), s.tilt)
      gl.uniform3f(u('uIntro'), smoother(opening / 0.7), 1 + 3 * (1 - eased) * (1 - eased), 0.25 + 0.75 * eased)
      gl.uniform1f(u('uLightMode'), s.light ? 1 : 0)
      gl.uniform1f(u('uOpacity'), s.opacity)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      const settling =
        Math.abs(mouse.x - (tracking ? pointer.x : 0.5)) > 1e-4 ||
        Math.abs(mouse.y - (tracking ? pointer.y : 0.5)) > 1e-4 ||
        Math.abs((tracking ? 1 : 0) - mouse.presence) > 1e-3 ||
        pulses.length > 0
      const busy = !reduced && settled && (s.speed > 0 || opening < 1 || settling)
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
    wakeRef.current = () => {
      resize()
      wake()
    }

    const locate = (event: PointerEvent) => {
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

    const onPointerMove = (event: PointerEvent) => {
      if (reduced) return
      const spot = locate(event)
      pointer.x = spot.x
      pointer.y = spot.y
      pointer.inside = spot.inside
      wake()
    }
    const onPointerDown = (event: PointerEvent) => {
      const s = settingsRef.current
      const spot = locate(event)
      if (!spot.inside || !s.clickPulse || reduced) return
      pulses.push({ x: spot.x * (size.width / size.height), y: spot.y, age: 0 })
      if (pulses.length > MAX_PULSES) pulses.shift()
      wake()
    }
    const onLeave = () => {
      pointer.inside = false
      wake()
    }
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') onLeave()
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('pointercancel', onPointerUp, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)

    const onLost = (event: Event) => {
      event.preventDefault()
      lost = true
      cancelAnimationFrame(raf)
      raf = 0
    }
    const onRestored = () => setGeneration(value => value + 1)
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)

    const resizeObserver = new ResizeObserver(() => {
      resize()
      wake()
    })
    resizeObserver.observe(container)

    const intersection = new IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting)
      wake()
    })
    intersection.observe(container)

    const onVisibility = () => {
      pageVisible = document.visibilityState !== 'hidden'
      wake()
    }
    document.addEventListener('visibilitychange', onVisibility)

    resize()
    wake()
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
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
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
