'use client'
// Watercolor gradient, extracted from the Feral UI gradient bundle the project owner supplied
// (recipe "Candy Sky"). Only the WATERCOLOR path is kept: the same shader, noise texture, layer
// maths and parameters. The other 30-odd engines, their font loaders and a Vite-only
// `import.meta.env` read (which crashes under Next.js) are left out.
// HawaHisaab changes: draws straight into its own canvas, at most ~30 frames a second, one still
// frame under prefers-reduced-motion, a CSS gradient behind it when WebGL is unavailable, and the
// washes lean toward the cursor (or the last tap) while animating.

import { useEffect, useRef } from 'react'
import { afterSettle, softwareGl } from '@/lib/ambient'

export type WatercolorParams = {
  wetness: number
  pigment: number
  scale: number
  spread: number
  blooms: number
  granulation: number
  edges: number
  texture: number
  paperWarmth: number
  coverage: number
  seed: number
  angle: number
  layers: number
  technique: 'wash' | 'pools' | 'veil'
}
export type WatercolorRecipe = {
  stops: string[]
  divs?: number[]
  speed: number
  startT: number
  params: WatercolorParams
}

/** The recipe exactly as exported ("Candy Sky", Feral UI). */
const CANDY_SKY: WatercolorRecipe = {
  stops: ['#579CEB', '#82BDF5', '#AAAFF6', '#C4B3FA'],
  divs: [0.25, 0.5, 0.75],
  speed: 15,
  startT: 25.33334,
  params: {
    wetness: 88,
    pigment: 38,
    scale: 46,
    spread: 36,
    blooms: 16,
    granulation: 14,
    edges: 18,
    texture: 12,
    paperWarmth: 2,
    coverage: 88,
    seed: 1873,
    angle: 280,
    layers: 8,
    technique: 'wash',
  },
}

const MAX_LAYERS = 8
const CLOCK_ZERO = 20.75 // the bundle's time origin
const RATE = 1.2
const FRAME_MS = 33

const FRAGMENT = `precision highp float;
uniform vec2 u_res;
uniform sampler2D u_noise;
uniform vec4 u_shape[8];
uniform vec4 u_pigment[8];
uniform vec2 u_turn[8];
uniform vec3 u_bloom[8];
uniform vec4 u_flow;
uniform float u_layers,u_seed,u_angle,u_scale,u_spread,u_wetness,u_pigmentStrength;
uniform float u_blooms,u_granulation,u_edges,u_texture,u_warmth,u_veil;
vec4 field(vec2 p) {
  vec2 f=fract(p); f=f*f*(3.0-2.0*f);
  return texture2D(u_noise,(mod(floor(p),256.0)+f+0.5)/256.0);
}
void main(){
  vec2 uv=vec2(gl_FragCoord.x/u_res.x,1.0-gl_FragCoord.y/u_res.y);
  float aspect=u_res.x/u_res.y;
  vec2 paper=(uv-0.5)*vec2(aspect,1.0)/max(1.0,aspect);
  float cs=cos(u_angle),sn=sin(u_angle);
  vec2 p=vec2(paper.x*cs-paper.y*sn,paper.x*sn+paper.y*cs)*u_scale;
  vec2 offset=vec2(mod(u_seed*13.71,197.0),mod(u_seed*7.93,211.0));
  vec4 large=field(p*3.7+offset+u_flow.xy);
  vec4 mid=field(p*11.8+offset+large.rg*1.7+u_flow.zw);
  vec4 fine=field(p*43.0+offset+mid.rg*0.8+u_flow.xy*0.35);
  vec2 warp=((large.rg-0.5)*0.44+(mid.rg-0.5)*0.16+(fine.rg-0.5)*0.027)*(0.25+u_spread*1.4);
  float frequency=min(620.0,min(u_res.x,u_res.y)*0.45);
  vec4 tooth=field(paper*frequency+vec2(37.0,89.0));
  vec4 fiber=field(paper*min(210.0,frequency*0.45)+vec2(71.0,13.0));
  float grain=(tooth.r-0.5)*0.68+(fiber.g-0.5)*0.32;
  float feather=0.025+u_wetness*0.31+u_veil*0.13;
  vec3 absorption=vec3(0.0);
  for(int i=0;i<8;i++){
    if(float(i)>=u_layers) break;
    vec2 delta=p+warp-u_shape[i].xy;
    vec2 turn=u_turn[i];
    vec2 q=vec2(delta.x*turn.x-delta.y*turn.y,delta.x*turn.y+delta.y*turn.x)/u_shape[i].zw;
    float d=length(q)+(fine.b-0.5)*0.08;
    float mask=1.0-smoothstep(1.0-feather,1.0+feather,d);
    float cloud=mix(large.b,large.a,mod(float(i),2.0));
    float uneven=0.55+cloud*0.8+(mid.b-0.5)*0.34;
    float edgeDistance=(d-(0.97-feather*0.28))/(0.014+feather*0.13);
    float ridge=exp(-edgeDistance*edgeDistance);
    ridge*=u_edges*(0.12+mid.a*0.45)*(1.0-u_wetness*0.45);
    vec2 b=q-u_bloom[i].xy;
    float bd=length(b)+(mid.a-0.5)*0.42+(fine.a-0.5)*0.13;
    float bloomRadius=0.2+u_blooms*(0.32+u_bloom[i].z);
    float bloom=(1.0-smoothstep(bloomRadius-0.09,bloomRadius+0.08,bd))*u_blooms;
    float bloomDistance=(bd-bloomRadius-0.045)/0.036;
    float bloomEdge=exp(-bloomDistance*bloomDistance)*u_blooms*0.33;
    float granulate=max(0.15,1.0+grain*u_granulation*0.85+(fine.g-0.5)*u_granulation*0.32);
    float density=(mask*uneven*(1.0-bloom*0.78)+ridge+bloomEdge*mask)*granulate;
    density*=u_pigment[i].a*u_pigmentStrength;
    absorption+=u_pigment[i].rgb*density;
  }
  vec3 paperColor=mix(vec3(0.995,0.994,0.989),vec3(0.99,0.949,0.867),u_warmth);
  vec3 color=paperColor*exp(-absorption);
  color*=1.0+grain*u_texture*0.095+(fiber.b-0.5)*u_texture*0.026;
  gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
}`

const lcg = (seed: number) => {
  let s = seed >>> 0
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0), s / 4294967296)
}
const wave = (t: number, k: number, phase: number) => Math.sin(t * k + phase) - Math.sin(phase)

// 256×256 RGBA noise, the same fixed seed as the bundle so the paper looks identical.
let noise: Uint8Array | null = null
const noiseTexture = () => {
  if (noise) return noise
  const r = lcg(1977)
  noise = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(r() * 256)
  return noise
}

/** Pigment absorption per stop (Beer–Lambert), as the bundle computes it. */
const absorption = (stops: string[]) =>
  stops
    .filter(s => /^#[0-9a-f]{6}$/i.test(s))
    .slice(0, 12)
    .map(s => {
      const n = parseInt(s.slice(1), 16)
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => -Math.log(Math.max(0.025, c / 255)))
    })
const flow = (t: number) => [
  0.32 * wave(t, 0.72, 0),
  0.3 * wave(t, 0.57, 1.3),
  0.28 * wave(t, 0.39, 0.7),
  0.3 * wave(t, 0.83, 2.1),
]

/** One wash per layer: position, radii, rotation, strength, colour and bloom, drifting with time t. */
function layers(p: WatercolorParams, stops: string[], divs: number[] | undefined, t: number) {
  const rand = lcg(p.seed * 8191)
  const pig = absorption(stops)
  const edges = [
    0,
    ...(divs?.length === pig.length - 1 && divs.every((d, i) => Number.isFinite(d) && d >= (divs[i - 1] ?? 0) && d <= 1)
      ? divs
      : pig.slice(1).map((_, i) => (i + 1) / pig.length)),
    1,
  ]
  const edge = (i: number) => edges[i] ?? 0
  const widths = pig.map((_, i) => edge(i + 1) - edge(i))
  const centres = pig.map((_, i) => (edge(i + 1) + edge(i)) * 0.5)
  return Array.from({ length: p.layers }, (_, u) => {
    const pos = (u + 0.5) / p.layers
    const weight = widths.map((w, i) => w * Math.exp(-0.5 * ((pos - (centres[i] ?? 0)) / (0.13 + 0.2 / p.layers)) ** 2))
    const total = Math.max(
      1e-8,
      weight.reduce((a, b) => a + b, 0),
    )
    const color = [0, 1, 2].map(ch => pig.reduce((sum, c, i) => sum + ((c[ch] ?? 0) * (weight[i] ?? 0)) / total, 0))
    const phase = u * 1.71 + p.seed * 0.007
    const rot = (rand() - 0.5) * 2.5 + 0.12 * wave(t, 0.47, phase)
    const radius = (0.12 + (p.coverage / 100) * 0.26) * (0.76 + rand() * 0.46)
    const x = (pos - 0.5) * 1.4 + (rand() - 0.5) * 0.2 + 0.09 * wave(t, 0.67, phase)
    const y =
      Math.sin(pos * Math.PI * 2 + p.seed * 0.7) * 0.2 + (rand() - 0.5) * 0.28 + 0.075 * wave(t, 0.59, phase + 1.6)
    return {
      x,
      y,
      rx: radius * (p.technique === 'veil' ? 1.7 : 1.22) * (1 + 0.09 * wave(t, 0.81, phase)),
      ry: radius * (p.technique === 'pools' ? 0.84 : 1.1) * (1 + 0.09 * wave(t, 0.63, phase + 1.8)),
      c: Math.cos(rot),
      s: Math.sin(rot),
      strength: 0.68 + rand() * 0.4,
      color,
      bloom: [
        0.36 * Math.sin(u * 2.3 + 1) + 0.12 * wave(t, 0.41, phase),
        0.36 * Math.cos(u * 1.7) + 0.12 * wave(t, 0.53, phase + 1.2),
        0.04 * wave(t, 0.65, phase),
      ],
    }
  })
}

export function Watercolor({ recipe = CANDY_SKY, className = '' }: { recipe?: WatercolorRecipe; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const gl = canvas?.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    })
    if (!canvas || !gl) return // the CSS gradient behind the canvas stays visible
    const program = gl.createProgram()
    if (!program) return
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, 'attribute vec2 position; void main(){gl_Position=vec4(position,0.0,1.0);}'],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(kind)
      if (!shader) return
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.warn('Watercolor shader:', gl.getShaderInfoLog(shader))
        return
      }
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Watercolor link:', gl.getProgramInfoLog(program))
      return
    }
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'position')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTexture())
    const u = (name: string) => gl.getUniformLocation(program, `u_${name}`)
    gl.uniform1i(u('noise'), 0)

    const p = recipe.params
    for (const k of ['spread', 'wetness', 'blooms', 'granulation', 'edges', 'texture'] as const)
      gl.uniform1f(u(k), p[k] / 100)
    gl.uniform1f(u('warmth'), p.paperWarmth / 100)
    gl.uniform1f(u('layers'), p.layers)
    gl.uniform1f(u('seed'), p.seed)
    gl.uniform1f(u('angle'), (p.angle * Math.PI) / 180)
    gl.uniform1f(u('scale'), 1.75 - (p.scale / 100) * 1.2)
    gl.uniform1f(u('pigmentStrength'), (p.pigment / 100) * 1.05)
    gl.uniform1f(u('veil'), p.technique === 'veil' ? 1 : 0)
    const shape = new Float32Array(MAX_LAYERS * 4),
      pigment = new Float32Array(MAX_LAYERS * 4),
      turn = new Float32Array(MAX_LAYERS * 2),
      bloom = new Float32Array(MAX_LAYERS * 3)

    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    // ponytail: animated frames render at most 720 px on the long side (as the bundle does) and are scaled up; the wash is soft enough not to show it.
    const resize = (maxSide: number) => {
      const rect = canvas.getBoundingClientRect(),
        dpr = Math.min(2, devicePixelRatio || 1)
      const fit = Math.min(1, maxSide / Math.max(1, rect.width * dpr, rect.height * dpr))
      const w = Math.max(1, Math.round(rect.width * dpr * fit)),
        h = Math.max(1, Math.round(rect.height * dpr * fit))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      gl.uniform2f(u('res'), w, h)
    }
    // Cursor follow (HawaHisaab addition): `aim` is the pointer in the shader's paper units, `lean` eases toward it,
    // and each wash shifts by lean × its own depth factor (front layers more), turned into the shader's rotated space.
    const aim = { x: 0, y: 0 },
      lean = { x: 0, y: 0 }
    const cs = Math.cos((p.angle * Math.PI) / 180),
      sn = Math.sin((p.angle * Math.PI) / 180),
      sc = 1.75 - (p.scale / 100) * 1.2
    const onPointer = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect(),
        k = Math.max(1, r.width / r.height)
      aim.x = (((e.clientX - r.left) / r.width - 0.5) * (r.width / r.height)) / k
      aim.y = ((e.clientY - r.top) / r.height - 0.5) / k
    }
    addEventListener('pointermove', onPointer, { passive: true })
    addEventListener('pointerdown', onPointer, { passive: true })
    const draw = (t: number) => {
      layers(p, recipe.stops, recipe.divs, t).forEach((l, i) => {
        const f = 0.22 + (0.38 * i) / Math.max(1, p.layers - 1)
        l.x += (lean.x * cs - lean.y * sn) * sc * f
        l.y += (lean.x * sn + lean.y * cs) * sc * f
        shape.set([l.x, l.y, l.rx, l.ry], i * 4)
        pigment.set([...l.color, l.strength], i * 4)
        turn.set([l.c, l.s], i * 2)
        bloom.set(l.bloom, i * 3)
      })
      gl.uniform4fv(u('shape'), shape)
      gl.uniform4fv(u('pigment'), pigment)
      gl.uniform2fv(u('turn'), turn)
      gl.uniform3fv(u('bloom'), bloom)
      gl.uniform4fv(u('flow'), flow(t))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }

    const t0 = recipe.startT - CLOCK_ZERO
    const perSecond = (recipe.speed / 100) * RATE
    let raf = 0,
      start = performance.now(),
      last = 0
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (now - last < FRAME_MS) return
      const ease = 1 - Math.exp(-Math.min(0.1, (now - last) / 1000) / 0.35)
      lean.x += (aim.x - lean.x) * ease
      lean.y += (aim.y - lean.y) * ease
      last = now
      draw(t0 + ((now - start) / 1000) * perSecond)
    }
    // Reduced motion: one sharp still frame. Otherwise the first frame at once, the loop once the page has settled (lib/ambient).
    let disposed = false
    // No GPU (software WebGL): the same still frame as reduced motion.
    const still = softwareGl(gl)
    const run = () => {
      cancelAnimationFrame(raf)
      if (motion.matches || still) {
        resize(1600)
        draw(t0)
        return
      }
      resize(720)
      draw(t0)
      void afterSettle().then(() => {
        if (disposed || motion.matches || still) return
        cancelAnimationFrame(raf)
        start = performance.now()
        raf = requestAnimationFrame(loop)
      })
    }
    const sizes = new ResizeObserver(() => {
      resize(motion.matches || still ? 1600 : 720)
      if (motion.matches || still) draw(t0)
    })
    sizes.observe(canvas)
    motion.addEventListener('change', run)
    run()
    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      sizes.disconnect()
      motion.removeEventListener('change', run)
      removeEventListener('pointermove', onPointer)
      removeEventListener('pointerdown', onPointer)
    }
  }, [recipe])

  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 overflow-hidden ${className}`}
      style={{ background: `linear-gradient(160deg, ${recipe.stops.join(', ')})` }}
    >
      <canvas ref={ref} className="absolute inset-0 block h-full w-full" />
    </div>
  )
}
