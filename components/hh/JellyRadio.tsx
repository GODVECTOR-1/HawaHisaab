'use client'
// JellyRadio (supplied by the project owner), ported to TypeScript.
// HawaHisaab changes: a `nav` size with 44 px chips (touch targets), and `value=""` selects nothing
// (used on pages that are not in the tab bar, such as Settings).

import {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { animate, motion, motionValue, useReducedMotion, useTransform, type MotionValue } from 'motion/react'
import './JellyRadio.css'

type Item = { value: string; label: ReactNode; icon?: ReactNode; disabled?: boolean }
type MV = { x: MotionValue<number>; sx: MotionValue<number>; sy: MotionValue<number> }

const DEFAULT_ITEMS = ['Off', 'Low', 'Medium', 'High', 'Max']
const SIZES: Record<string, [number, number, number]> = {
  sm: [28, 12, 12],
  md: [36, 13, 16],
  lg: [44, 14, 20],
  nav: [44, 13, 10],
}

const spring = (k: number, m: number, bounce: number) => ({
  type: 'spring' as const,
  stiffness: k,
  damping: 2 * Math.sqrt(k * m) * (1 - bounce),
  mass: m,
})

type Config = {
  swell: number
  barge: number
  shrink: number
  jelly: number
  bounce: number
  stagger: number
  stiffness: number
  reduce: boolean | null
  count: number
}

/** The selection being animated to: its index (-1 = none), how far neighbours move aside, and the layout. */
type Target = { sel: number; push: number; rtl: boolean; instant: boolean }

/**
 * Moves chip `i` for selection `sel` (-1 = none): the selected chip swells, the others shrink a little and are
 * pushed aside, each a little later the further it is from the selection.
 */
function moveChip(mv: MV, i: number, { sel, push, rtl, instant }: Target, C: Config) {
  const far = sel < 0 ? 0 : Math.abs(i - sel)
  const dir = sel < 0 ? 0 : Math.sign(i - sel) * (rtl ? -1 : 1)
  const x = dir * push
  const s = sel < 0 ? 1 : i === sel ? 1 + C.swell : 1 - C.shrink
  if (instant) {
    mv.x.jump(x)
    mv.sx.jump(s)
    mv.sy.jump(s)
    return
  }
  const k = C.stiffness * (1 - 0.12 * Math.min(far, 3))
  const inFlight = mv.x.isAnimating() || mv.sx.isAnimating() || mv.sy.isAnimating()
  const delay = inFlight ? 0 : (far * C.stagger) / 1000
  const j = C.jelly
  animate(mv.x, x, { ...spring(k, 0.9, C.bounce), delay })
  animate(mv.sx, s, { ...spring(k * (1 + 0.24 * j), 0.9 - 0.1 * j, Math.min(0.85, C.bounce + 0.3 * j)), delay })
  animate(mv.sy, s, { ...spring(k * (1 - 0.14 * j), 0.9 + 0.05 * j, C.bounce), delay: delay + 0.05 * j })
}

/** The next enabled index from `i` in direction `dir` (wrapping), or `i` when every other item is disabled. */
export function stepFrom(list: { disabled?: boolean }[], i: number, dir: number) {
  const n = list.length
  let j = i
  for (let tries = 0; tries < n; tries++) {
    j = (j + dir + n) % n
    if (!list[j]?.disabled) return j
  }
  return i
}

/** Radio-group keys (WAI-ARIA): arrows move (wrapping, skipping disabled), Home / End jump, Space / Enter select. */
export function keyTarget(key: string, i: number, list: { disabled?: boolean }[]): number | null {
  if (key === 'ArrowRight' || key === 'ArrowDown') return stepFrom(list, i, 1)
  if (key === 'ArrowLeft' || key === 'ArrowUp') return stepFrom(list, i, -1)
  if (key === 'Home') return stepFrom(list, -1, 1)
  if (key === 'End') return stepFrom(list, list.length, -1)
  if (key === ' ' || key === 'Enter') return i
  return null
}

/** Pads the group so a swollen, pushed chip never clips; returns each chip's width (the push is based on it). */
function padGroup(group: HTMLElement, chips: (HTMLButtonElement | null)[], swell: number, barge: number) {
  const widths = chips.map(el => el?.offsetWidth ?? 0)
  const chipH = chips[0]?.offsetHeight ?? 0
  const maxW = Math.max(0, ...widths)
  group.style.setProperty('--jr-pad-x', `${Math.ceil((maxW * swell * 1.3) / 2 + barge) + 2}px`)
  group.style.setProperty('--jr-pad-y', `${Math.ceil((chipH * swell) / 2) + 2}px`)
  return widths
}

const Chip = forwardRef<
  HTMLButtonElement,
  { mv: MV; children: ReactNode } & React.ComponentProps<typeof motion.button>
>(function Chip({ mv, children, ...rest }, ref) {
  const transform = useTransform(() => `translateX(${mv.x.get()}px) scale(${mv.sx.get()}, ${mv.sy.get()})`)
  return (
    <motion.button ref={ref} style={{ transform }} {...rest}>
      {children}
    </motion.button>
  )
})

type JellyRadioProps = {
  items?: (string | Item)[]
  value?: string
  defaultValue?: string
  onChange?: (value: string, index: number) => void
  chipColor?: string
  activeColor?: string
  textColor?: string
  activeTextColor?: string
  size?: keyof typeof SIZES
  gap?: number
  radius?: number
  swell?: number
  barge?: number
  shrink?: number
  jelly?: number
  bounce?: number
  stagger?: number
  stiffness?: number
  disabled?: boolean
  ariaLabel?: string
  className?: string
}

export default function JellyRadio({
  items = DEFAULT_ITEMS,
  value,
  defaultValue,
  onChange,
  chipColor = '#27272a',
  activeColor = '#f5f5f5',
  textColor = '#f5f5f5',
  activeTextColor = '#18181b',
  size = 'md',
  gap = 8,
  radius = 18,
  swell = 0.2,
  barge = 6,
  shrink = 0.05,
  jelly = 1,
  bounce = 0.25,
  stagger = 22,
  stiffness = 580,
  disabled = false,
  ariaLabel = 'Options',
  className = '',
}: JellyRadioProps) {
  const list: Item[] = items.map(it => (typeof it === 'string' ? { value: it, label: it } : it))
  const [inner, setInner] = useState(() => defaultValue ?? list[0]?.value)
  const current = value ?? inner
  const at = list.findIndex(it => it.value === current) // -1 = nothing selected
  const reduce = useReducedMotion()
  const groupRef = useRef<HTMLDivElement>(null)
  const chipRefs = useRef<(HTMLButtonElement | null)[]>([])
  const widths = useRef<number[]>([])
  const mvs = useRef<MV[]>([])
  const applied = useRef(at)
  const cfg = useRef({ swell, barge, shrink, jelly, bounce, stagger, stiffness, reduce, count: list.length })
  // Declared before the layout effect that calls apply(), so apply() always reads this render's settings.
  useLayoutEffect(() => {
    cfg.current = { swell, barge, shrink, jelly, bounce, stagger, stiffness, reduce, count: list.length }
  })
  const [h, font, px] = SIZES[size] ?? [36, 13, 16] // md
  const itemsKey = list.map(it => it.value).join('|')

  const mvFor = (i: number) => {
    let mv = mvs.current[i]
    if (!mv) {
      mv = { x: motionValue(0), sx: motionValue(1), sy: motionValue(1) }
      mvs.current[i] = mv
    }
    return mv
  }

  const apply = (sel: number, instant: boolean) => {
    const C = cfg.current
    const group = groupRef.current
    const rtl = group ? getComputedStyle(group).direction === 'rtl' : false
    const push = sel < 0 ? 0 : ((widths.current[sel] ?? 0) * C.swell) / 2 + C.barge
    const target = { sel, push, rtl, instant: instant || Boolean(C.reduce) }
    for (let i = 0; i < C.count; i++) moveChip(mvFor(i), i, target, C)
  }

  const measure = () => {
    if (groupRef.current) widths.current = padGroup(groupRef.current, chipRefs.current, swell, barge)
  }
  useLayoutEffect(() => {
    const settle = () => {
      measure()
      apply(applied.current, true)
    }
    settle()
    const observer = new ResizeObserver(settle)
    if (groupRef.current) observer.observe(groupRef.current)
    document.fonts?.ready.then(settle)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, size, gap, swell, barge, shrink])
  // A value changed from outside (here: the route) animates like a tap.
  useEffect(() => {
    if (applied.current === at) return
    applied.current = at
    apply(at, false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at])
  useEffect(
    () => () =>
      mvs.current.forEach(mv => {
        mv.x.destroy()
        mv.sx.destroy()
        mv.sy.destroy()
      }),
    [],
  )

  const commit = (i: number, instant: boolean) => {
    if (disabled || i === at || !list[i] || list[i].disabled) return
    applied.current = i
    apply(i, instant)
    if (value === undefined) setInner(list[i].value)
    onChange?.(list[i].value, i)
  }
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const next = keyTarget(e.key, i, list)
    if (next === null) return
    e.preventDefault()
    commit(next, true)
    chipRefs.current[next]?.focus()
  }

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={ariaLabel}
      data-disabled={disabled ? '' : undefined}
      className={`jelly-radio${className ? ` ${className}` : ''}`}
      style={
        {
          '--jr-chip': chipColor,
          '--jr-active': activeColor,
          '--jr-text': textColor,
          '--jr-active-text': activeTextColor,
          '--jr-gap': `${gap}px`,
          '--jr-radius': `${radius}px`,
          '--jr-h': `${h}px`,
          '--jr-font': `${font}px`,
          '--jr-px': `${px}px`,
        } as CSSProperties
      }
    >
      {/* eslint-disable-next-line react-hooks/refs -- each chip's motion values are created once on first render and keep their identity */}
      {list.map((it, i) => (
        <Chip
          key={it.value}
          mv={mvFor(i)}
          ref={el => {
            chipRefs.current[i] = el
          }}
          type="button"
          role="radio"
          aria-checked={i === at}
          tabIndex={i === at || (at < 0 && i === 0) ? 0 : -1}
          disabled={disabled || !!it.disabled}
          className="jelly-radio__chip"
          data-on={i === at ? 'true' : 'false'}
          onClick={e => commit(i, e.detail === 0)}
          onKeyDown={e => onKeyDown(e, i)}
        >
          <span className="jelly-radio__skin">
            {it.icon ? (
              <span className="jelly-radio__icon" aria-hidden="true">
                {it.icon}
              </span>
            ) : null}
            <span className="jelly-radio__label">{it.label}</span>
          </span>
        </Chip>
      ))}
    </div>
  )
}
