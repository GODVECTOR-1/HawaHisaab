// Cloud Sky — Originkit (supplied by the project owner).
// HawaHisaab changes: no 1200x800 minimum size (it broke phones), DPR capped (1 by default),
// at most ~30 frames a second, one still frame under prefers-reduced-motion, pointer read from the
// window (the sky sits behind the page), and an optional night layer: stars and a moon.

"use client"

import * as React from "react"
import { useEffect, useRef } from "react"
import { afterSettle, softwareGl } from "@/lib/ambient"
import { FRAG_SRC, VERT_SRC } from "./shaders/cloud-sky"

// ponytail: soft clouds look the same at 1x, and the shader is the heaviest thing on the page;
// raise to 2 if a sharp-sky review ever asks for it.
const DEFAULT_MAX_DPR = 1
const FRAME_MS = 33

// Drift speeds of the cloud layers (cells/sec at Speed 50); the shader-only constants live in shaders/cloud-sky.ts.
const NEAR_DRIFT = 0.055 // cells/sec at Speed 50
const FAR_DRIFT = 0.026
const CIRRUS_DRIFT = 0.014

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const sh = gl.createShader(type)
    if (!sh) return null
    gl.shaderSource(sh, src)
    gl.compileShader(sh)
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error("CloudSky shader:", gl.getShaderInfoLog(sh))
        gl.deleteShader(sh)
        return null
    }
    return sh
}

type RGBA = [number, number, number, number]

function parseColor(input: string | undefined, fb: RGBA): RGBA {
    if (!input) return fb
    const str = String(input).trim()
    if (str.charAt(0) === "#") {
        let hex = str.slice(1)
        if (hex.length === 3 || hex.length === 4) {
            const d = (i: number) => hex.charAt(i).repeat(2)
            hex = d(0) + d(1) + d(2) + (hex.length === 4 ? d(3) : "")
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
        const [r = "0", g = "0", b = "0", a] = m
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
    return typeof v === "number" && isFinite(v) ? v : fb
}

function clampN(v: number, lo: number, hi: number): number {
    return v < lo ? lo : v > hi ? hi : v
}

export type Clouds = { softness?: number; shadow?: number; cirrus?: number }
export type Sun = { x?: number; y?: number; glow?: string }
type Pointer = { parallax?: number; wind?: number; damping?: number }

const CLOUD_DEFAULTS: Required<Clouds> = { softness: 100, shadow: 100, cirrus: 45 }
const SUN_DEFAULTS: Required<Sun> = { x: 78, y: 92, glow: "rgba(232, 243, 255, 0.9)" }
const POINTER_DEFAULTS: Required<Pointer> = { parallax: 100, wind: 100, damping: 20 }

export interface CloudSkyProps {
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
    pointer?: Pointer
    /** Star brightness 0–1 (0 = none). */
    stars?: number
    /** Draw a moon at the sun position, brightness 0–1. */
    moon?: number
    maxDpr?: number
}

export function CloudSky(props: CloudSkyProps) {
    const {
        style,
        background = "#0075FF",
        baseColor = "#B4D2F0",
        accentColor = "#FFFFFF",
        density = 100,
        speed = 64,
        size = 130,
        clouds,
        sun,
        pointer,
        width,
        height,
        stars = 0,
        moon = 0,
        maxDpr = DEFAULT_MAX_DPR,
    } = props

    const clouds_ = { ...CLOUD_DEFAULTS, ...(clouds || {}) }
    const sun_ = { ...SUN_DEFAULTS, ...(sun || {}) }
    const pointer_ = { ...POINTER_DEFAULTS, ...(pointer || {}) }

    const canvasRef = useRef<HTMLCanvasElement>(null)
    const sizeRef = useRef({ w: 0, h: 0 })

    // Every live input is read from a ref inside the loop, so a weather change never rebuilds the GL context.
    const vRef = useRef<Record<string, number | string>>({})
    const live: Record<string, number | string> = {
        zenith: background,
        horizon: baseColor,
        cloud: accentColor,
        glow: sun_.glow,
        coverage: clampN(num(density, 55), 0, 100) / 100,
        speed: clampN(num(speed, 50), 0, 100) / 50,
        size: clampN(num(size, 100), 20, 300) / 100,
        softness: 4.5 / Math.max(0.15, clampN(num(clouds_.softness, 100), 20, 300) / 100),
        shadow: clampN(num(clouds_.shadow, 100), 0, 200) / 100,
        cirrus: clampN(num(clouds_.cirrus, 45), 0, 100) / 100,
        sunX: clampN(num(sun_.x, 78), 0, 100) / 100,
        sunY: clampN(num(sun_.y, 92), 0, 100) / 100,
        parallax: clampN(num(pointer_.parallax, 100), 0, 300) / 100,
        wind: clampN(num(pointer_.wind, 100), 0, 300) / 100,
        damping: clampN(num(pointer_.damping, 20), 1, 100),
        stars: clampN(num(stars, 0), 0, 1),
        moon: clampN(num(moon, 0), 0, 1),
        maxDpr: clampN(num(maxDpr, 1), 1, 2),
    }
    // Refs are written after render (React's rules), and before the effects below read them: effects run in order.
    useEffect(() => {
        sizeRef.current = { w: num(width, 0), h: num(height, 0) }
        vRef.current = live
    })

    const ptrRef = useRef({ x: 0, y: 0, inside: false })
    const redrawRef = useRef<() => void>(() => {})

    useEffect(() => {
        const canvas = canvasRef.current
        if (!canvas) return
        const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false })
        if (!gl) return // the parent's CSS gradient stays visible

        const vs = compile(gl, gl.VERTEX_SHADER, VERT_SRC)
        const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
        if (!vs || !fs) return
        const prog = gl.createProgram()
        if (!prog) return
        gl.attachShader(prog, vs)
        gl.attachShader(prog, fs)
        gl.linkProgram(prog)
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            console.error("CloudSky link:", gl.getProgramInfoLog(prog))
            return
        }
        gl.useProgram(prog)

        const buf = gl.createBuffer()
        gl.bindBuffer(gl.ARRAY_BUFFER, buf)
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
        const aPos = gl.getAttribLocation(prog, "a_pos")
        gl.enableVertexAttribArray(aPos)
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0)

        const locs: Record<string, WebGLUniformLocation | null> = {}
        const u = (name: string) => {
            if (!(name in locs)) locs[name] = gl.getUniformLocation(prog, name)
            return locs[name] ?? null
        }

        const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
        let raf = 0
        let last = performance.now()
        let lastDraw = 0
        let nearX = 0
        let farX = 0
        let cirrusX = 0
        let leanX = 0
        let leanY = 0

        const draw = (now: number) => {
            const dt = Math.min(0.05, (now - last) / 1000)
            last = now
            const v = vRef.current
            const p = ptrRef.current

            const k = 1 - Math.exp(-(v.damping as number) * 0.12 * dt)
            leanX += ((p.inside ? p.x : 0) - leanX) * k
            leanY += ((p.inside ? p.y : 0) - leanY) * k

            const gust = 1 + leanX * (v.wind as number)
            const rate = (v.speed as number) * gust
            nearX = (nearX - NEAR_DRIFT * rate * dt) % 1000
            farX = (farX - FAR_DRIFT * rate * dt) % 1000
            cirrusX = (cirrusX - CIRRUS_DRIFT * rate * dt) % 1000

            const dpr = Math.min(window.devicePixelRatio || 1, v.maxDpr as number)
            const cw = sizeRef.current.w || canvas.clientWidth || 1200
            const ch = sizeRef.current.h || canvas.clientHeight || 800
            const bw = Math.max(1, Math.round(cw * dpr))
            const bh = Math.max(1, Math.round(ch * dpr))
            if (canvas.width !== bw || canvas.height !== bh) {
                canvas.width = bw
                canvas.height = bh
            }
            gl.viewport(0, 0, bw, bh)

            const zen = parseColor(v.zenith as string, [0.369, 0.576, 0.824, 1])
            const hor = parseColor(v.horizon as string, [0.706, 0.824, 0.941, 1])
            const cld = parseColor(v.cloud as string, [1, 1, 1, 1])
            const glow = parseColor(v.glow as string, [0.91, 0.953, 1, 0.9])

            gl.uniform2f(u("uRes"), bw, bh)
            gl.uniform1f(u("uNearX"), nearX)
            gl.uniform1f(u("uFarX"), farX)
            gl.uniform1f(u("uCirrusX"), cirrusX)
            gl.uniform1f(u("uCoverage"), v.coverage as number)
            gl.uniform1f(u("uSize"), v.size as number)
            gl.uniform1f(u("uSoftness"), v.softness as number)
            gl.uniform1f(u("uShadow"), v.shadow as number)
            gl.uniform1f(u("uCirrus"), v.cirrus as number)
            gl.uniform2f(u("uSun"), v.sunX as number, v.sunY as number)
            gl.uniform2f(u("uParallax"), -leanX * (v.parallax as number) * 0.07, -leanY * (v.parallax as number) * 0.05)
            gl.uniform3f(u("uZenith"), zen[0], zen[1], zen[2])
            gl.uniform3f(u("uHorizon"), hor[0], hor[1], hor[2])
            gl.uniform3f(u("uCloud"), cld[0], cld[1], cld[2])
            gl.uniform4f(u("uGlow"), glow[0], glow[1], glow[2], glow[3])
            gl.uniform1f(u("uStars"), v.stars as number)
            gl.uniform1f(u("uMoon"), v.moon as number)
            gl.uniform1f(u("uTime"), (now / 1000) % 1000)
            gl.uniform1f(u("uDpr"), dpr)

            gl.drawArrays(gl.TRIANGLES, 0, 3)
        }

        const loop = (now: number) => {
            if (now - lastDraw >= FRAME_MS) { draw(now); lastDraw = now }
            raf = requestAnimationFrame(loop)
        }
        // Reduced motion: one still frame, redrawn only when the weather or the size changes.
        // Otherwise the first frame at once and the loop once the page has settled (lib/ambient).
        let disposed = false
        // No GPU (software WebGL): one still frame, like reduced motion.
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
        redrawRef.current = () => { if (motion.matches || still) draw(performance.now()) }

        const track = (e: PointerEvent) => {
            const r = canvas.getBoundingClientRect()
            if (r.width <= 0 || r.height <= 0) return
            ptrRef.current.x = ((e.clientX - r.left) / r.width) * 2 - 1
            ptrRef.current.y = 1 - ((e.clientY - r.top) / r.height) * 2
            ptrRef.current.inside = true
        }
        const onLeave = () => { ptrRef.current.inside = false }

        // The sky sits behind the page, so its own pointer events never fire: read the window instead.
        window.addEventListener("pointermove", track)
        document.documentElement.addEventListener("pointerleave", onLeave)
        window.addEventListener("blur", onLeave)
        motion.addEventListener("change", start)
        window.addEventListener("resize", redrawRef.current)
        start()

        // Never loseContext(): StrictMode's mount -> cleanup -> mount would reuse a force-lost one.
        return () => {
            disposed = true
            cancelAnimationFrame(raf)
            window.removeEventListener("pointermove", track)
            document.documentElement.removeEventListener("pointerleave", onLeave)
            window.removeEventListener("blur", onLeave)
            motion.removeEventListener("change", start)
            window.removeEventListener("resize", redrawRef.current)
        }
    }, [])

    // A still (reduced-motion) sky still has to follow a weather change.
    useEffect(() => { redrawRef.current() })

    return (
        <div
            style={{
                position: "relative",
                overflow: "hidden",
                background,
                isolation: "isolate",
                width: typeof width === "number" && width > 0 ? width : "100%",
                height: typeof height === "number" && height > 0 ? height : "100%",
                ...style,
            }}
        >
            <canvas
                ref={canvasRef}
                aria-hidden="true"
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }}
            />
        </div>
    )
}
