import type { Band } from './core/schemas'

/** Sky condition from Open-Meteo's WMO `weather_code`. */
export type Condition = 'clear' | 'partly' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow'

/** Sky condition for a WMO weather_code (Open-Meteo `weather_code`). */
export function conditionOf(code: number): Condition {
  if (code <= 1) return 'clear'
  if (code === 2) return 'partly'
  if (code === 3) return 'overcast'
  if (code === 45 || code === 48) return 'fog'
  if (code >= 51 && code <= 57) return 'drizzle'
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain'
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow'
  if (code >= 95) return 'storm'
  return 'partly'
}

export type Precip = { kind: 'rain' | 'snow' | 'storm'; intensity: number } | null
export type SkyLook = {
  zenith: string
  horizon: string
  cloud: string
  density: number
  size: number
  softness: number
  shadow: number
  cirrus: number
  glow: string
  speed: number
  sun: { x: number; y: number }
  /** Light text on top of this sky. */
  dark: boolean
  precip: Precip
  /** Star brightness 0–1 and moon brightness 0–1 (night only). */
  stars: number
  moon: number
  /** Pointer gusts and parallax: only the original sunny sky reacts to the pointer. */
  pointer: { parallax: number; wind: number; damping: number }
}

const calm = { parallax: 0, wind: 0, damping: 20 }
const base = { stars: 0, moon: 0, pointer: calm }

/** The CloudSky component exactly as supplied (its defaults plus its preset), used on sunny days. */
const ORIGINAL: SkyLook = {
  zenith: '#0075FF',
  horizon: '#B4D2F0',
  cloud: '#FFFFFF',
  density: 100,
  size: 130,
  softness: 200,
  shadow: 70,
  cirrus: 100,
  glow: '#FFFFFF',
  speed: 64,
  sun: { x: 100, y: 100 },
  dark: true,
  precip: null,
  stars: 0,
  moon: 0,
  pointer: { parallax: 300, wind: 300, damping: 50 },
}

const day: Record<Condition, SkyLook> = {
  clear: ORIGINAL,
  partly: ORIGINAL,
  overcast: {
    ...base,
    zenith: '#6E7F92',
    horizon: '#A3AFBC',
    cloud: '#DCE2E8',
    density: 100,
    size: 230,
    softness: 220,
    shadow: 110,
    cirrus: 0,
    glow: '#FFFFFF33',
    speed: 35,
    sun: { x: 70, y: 95 },
    dark: false,
    precip: null,
  },
  fog: {
    ...base,
    zenith: '#A7AFB7',
    horizon: '#CDD2D6',
    cloud: '#E6E9EB',
    density: 95,
    size: 280,
    softness: 300,
    shadow: 40,
    cirrus: 0,
    glow: '#FFFFFF22',
    speed: 20,
    sun: { x: 70, y: 95 },
    dark: false,
    precip: null,
  },
  drizzle: {
    ...base,
    zenith: '#56677A',
    horizon: '#8796A6',
    cloud: '#B9C3CD',
    density: 100,
    size: 220,
    softness: 220,
    shadow: 130,
    cirrus: 0,
    glow: '#FFFFFF11',
    speed: 45,
    sun: { x: 70, y: 95 },
    dark: true,
    precip: { kind: 'rain', intensity: 0.3 },
  },
  rain: {
    ...base,
    zenith: '#2F3A47',
    horizon: '#4E5B69',
    cloud: '#7D8995',
    density: 100,
    size: 250,
    softness: 200,
    shadow: 160,
    cirrus: 0,
    glow: '#00000000',
    speed: 60,
    sun: { x: 70, y: 95 },
    dark: true,
    precip: { kind: 'rain', intensity: 0.75 },
  },
  storm: {
    ...base,
    zenith: '#1A1F29',
    horizon: '#343B48',
    cloud: '#565F6E',
    density: 100,
    size: 270,
    softness: 180,
    shadow: 190,
    cirrus: 0,
    glow: '#00000000',
    speed: 80,
    sun: { x: 70, y: 95 },
    dark: true,
    precip: { kind: 'storm', intensity: 1 },
  },
  snow: {
    ...base,
    zenith: '#7F8C9B',
    horizon: '#C2CAD3',
    cloud: '#F1F4F7',
    density: 100,
    size: 220,
    softness: 260,
    shadow: 80,
    cirrus: 0,
    glow: '#FFFFFF22',
    speed: 25,
    sun: { x: 70, y: 95 },
    dark: false,
    precip: { kind: 'snow', intensity: 0.6 },
  },
}

// Night: a deep navy zenith, a moon high in the open sky, slow clouds lit faintly from below.
const moonAt = { x: 45, y: 86 }
const night: Partial<Record<Condition, SkyLook>> = {
  clear: {
    ...base,
    zenith: '#03070F',
    horizon: '#141A2B',
    cloud: '#2B3142',
    density: 20,
    size: 100,
    softness: 170,
    shadow: 50,
    cirrus: 15,
    glow: '#C9D6FF55',
    speed: 28,
    sun: moonAt,
    dark: true,
    precip: null,
    stars: 1,
    moon: 1,
  },
  partly: {
    ...base,
    zenith: '#050A17',
    horizon: '#181E30',
    cloud: '#323849',
    density: 58,
    size: 130,
    softness: 190,
    shadow: 70,
    cirrus: 25,
    glow: '#C9D6FF44',
    speed: 32,
    sun: moonAt,
    dark: true,
    precip: null,
    stars: 1,
    moon: 1,
  },
}

// How strongly each AQI band smears the sky toward smog. Bad air should look bad.
const haze: Record<Band, number> = {
  good: 0,
  satisfactory: 0.08,
  moderate: 0.18,
  poor: 0.3,
  very_poor: 0.42,
  severe: 0.55,
}

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
/** Mixes two #RRGGBB colours (an alpha suffix on `a` is kept). */
export function mix(a: string, b: string, t: number) {
  const [x, y] = [rgb(a), rgb(b)]
  return (
    '#' +
    x
      .map((v, i) =>
        Math.round(v + ((y[i] ?? v) - v) * Math.min(1, t))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('') +
    a.slice(7)
  )
}

/** The sky to draw for this weather and this air. */
export function skyLook(condition: Condition, isDay: boolean, band: Band): SkyLook {
  const h = haze[band]
  // Sunny days show the original component untouched.
  if (isDay && (condition === 'clear' || condition === 'partly')) return ORIGINAL

  if (!isDay) {
    const look = night[condition] ?? {
      ...day[condition],
      zenith: mix(day[condition].zenith, '#070C18', 0.8),
      horizon: mix(day[condition].horizon, '#161C2C', 0.75),
      cloud: mix(day[condition].cloud, '#2F3646', 0.65),
      glow: '#00000000',
      speed: day[condition].speed * 0.6,
      dark: true,
      stars: 0,
      moon: 0,
    }
    // City skyglow: sodium-orange light bounced off the air at the horizon, stronger in smog.
    // Smog also swallows the stars: at AQI "very poor" they shine at under half strength and the faint ones vanish.
    return {
      ...look,
      zenith: mix(look.zenith, '#221E1A', h * 0.6),
      horizon: mix(look.horizon, '#5A4434', 0.12 + h * 0.7),
      cloud: mix(look.cloud, '#4A4238', h * 0.5),
      stars: look.stars * Math.max(0.15, 1 - h * 1.3),
      moon: look.moon * (1 - h * 0.5),
    }
  }

  const look = day[condition]
  const smog = look.dark ? '#4A4336' : '#B9A98C'
  return {
    ...look,
    zenith: mix(look.zenith, smog, h),
    horizon: mix(look.horizon, smog, h * 1.2),
    cloud: mix(look.cloud, look.dark ? '#5C5548' : '#D8CDBB', h * 0.6),
    cirrus: Math.round(look.cirrus * (1 - h)),
  }
}
