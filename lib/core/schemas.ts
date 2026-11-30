import { z } from 'zod'

// One source of truth for every request/response in docs/API.md, shared by the UI and the server.
// The inferred types equal v0's lib/types.ts (checked in test/core/schemas.test.ts).

export const Band = z.enum(['good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe'])
export type Band = z.infer<typeof Band>
export const Lang = z.enum(['en', 'hi'])
export type Lang = z.infer<typeof Lang>
export const Slot = z.enum(['morning', 'afternoon', 'evening'])
export type Slot = z.infer<typeof Slot>

export const FallbackReason = z.enum([
  'timeout',
  'upstream',
  'upstream_busy',
  'unavailable',
  'invalid_output',
  'safety',
  'limit',
  'cap',
])
export type FallbackReason = z.infer<typeof FallbackReason>
const RETRYABLE: ReadonlySet<FallbackReason> = new Set<FallbackReason>(['timeout', 'upstream', 'invalid_output'])
/** Whether "Retry with AI" is offered: only for timeout/upstream/invalid_output, and only while AI is available (docs/AI.md, fallback reasons). */
export const canRetry = (reason: FallbackReason | null, aiAvailable: boolean): boolean =>
  aiAvailable && reason !== null && RETRYABLE.has(reason)

export const ProblemCode = z.enum([
  'BAD_REQUEST',
  'UNAUTHENTICATED',
  'NOT_FOUND',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'AIR_UNAVAILABLE',
  'PLACES_UNAVAILABLE',
  'DB_UNAVAILABLE',
  'INTERNAL',
])
export type ProblemCode = z.infer<typeof ProblemCode>

// ── household (mirrors the CHECK constraints in supabase/migrations/0001_init.sql) ──
export const AgeGroup = z.enum(['0_4', '5_12', '13_17', '18_59', '60_plus'])
export type AgeGroup = z.infer<typeof AgeGroup>
export const Condition = z.enum(['asthma_copd', 'heart', 'pregnancy'])
export type Condition = z.infer<typeof Condition>
export const CommuteMode = z.enum([
  'none',
  'walk',
  'cycle',
  'auto',
  'two_wheeler',
  'bus',
  'car_open',
  'car_ac',
  'metro',
])
export type CommuteMode = z.infer<typeof CommuteMode>
export const ActivityKind = z.enum(['none', 'walk', 'play', 'sports', 'yoga_outdoor'])
export type ActivityKind = z.infer<typeof ActivityKind>
export const RoomKind = z.enum(['bedroom', 'living', 'kitchen', 'study', 'other'])
export type RoomKind = z.infer<typeof RoomKind>
export const WindowHabit = z.enum(['mostly_closed', 'open_morning', 'open_often'])
export type WindowHabit = z.infer<typeof WindowHabit>
export const CookingFuel = z.enum(['lpg_png', 'induction', 'biomass', 'kerosene'])
export const IndoorSource = z.enum(['incense', 'mosquito_coil', 'smoking'])

/** 'HH:mm', 00:00–23:59. */
export const Clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:mm')
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD')
const atMost2dp = (n: number) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6
const Lat = z.number().min(6).max(38)
const Lon = z.number().min(68).max(98)

export const MemberDraft = z.object({
  nickname: z.string().trim().min(1).max(30),
  avatar: z.string().refine(s => [...s].length <= 8, 'at most 8 characters'),
  ageGroup: AgeGroup,
  conditions: z.array(Condition),
  commuteMode: CommuteMode,
  commuteStart: Clock.nullable(),
  commuteMinutes: z.number().int().min(0).max(240).nullable(),
  commuteKm: z.number().min(0).max(200).nullable(),
  activity: ActivityKind,
  activityStart: Clock.nullable(),
  activityMinutes: z.number().int().min(0).max(300).nullable(),
  daytimeIndoors: z.enum(['home', 'office', 'school']),
})
export type MemberDraft = z.infer<typeof MemberDraft>

export const RoomDraft = z.object({
  name: z.string().trim().min(1).max(30),
  kind: RoomKind,
  areaM2: z.number().min(3).max(200),
  heightM: z.number().min(2).max(6),
  purifierCadr: z.number().int().min(0).max(1500).nullable(),
  windowHabit: WindowHabit,
})
export type RoomDraft = z.infer<typeof RoomDraft>

export const HouseholdDraft = z.object({
  name: z.string().trim().min(1).max(60),
  lat: Lat,
  lon: Lon,
  placeLabel: z.string().max(120),
  lang: Lang,
  cookingFuel: CookingFuel,
  indoorSources: z.array(IndoorSource),
  members: z.array(MemberDraft).min(1).max(8),
  rooms: z.array(RoomDraft).max(10),
})
export type HouseholdDraft = z.infer<typeof HouseholdDraft>

// ── shared response pieces ──
export const SourceInfo = z.object({
  kind: z.enum(['cpcb_station', 'model_estimate']),
  name: z.string(),
  distanceKm: z.number().nullable(),
  observedAt: z.string(),
  stale: z.boolean(),
})
export type SourceInfo = z.infer<typeof SourceInfo>

export const Weather = z.object({
  tempC: z.number(),
  humidityPct: z.number(),
  windKmh: z.number(),
  windDirDeg: z.number(),
  precipMm: z.number(),
  code: z.number().int(),
  isDay: z.boolean(),
  observedAt: z.string(),
})
export type Weather = z.infer<typeof Weather>

export const Impact = z
  .object({
    deltaCig: z.number().nullable(),
    deltaPct: z.number().nullable(),
    deltaUg: z.number().nullable(),
    exposureQuantified: z.boolean(),
    co2Mode: z.enum(['number', 'qualitative', 'none']),
    deltaCo2g: z.number().nullable(),
    co2Direction: z.enum(['lower', 'higher']).nullable(),
  })
  .refine(
    i =>
      (i.co2Mode === 'number') === (i.deltaCo2g !== null) &&
      (i.co2Mode === 'qualitative') === (i.co2Direction !== null),
    'CO2 fields must match co2Mode',
  )
export type Impact = z.infer<typeof Impact>

// ── GET /api/air, /api/places, /api/health ──
export const AirQuery = z.object({
  lat: z.coerce.number().pipe(Lat).refine(atMost2dp, 'at most 2 decimals'),
  lon: z.coerce.number().pipe(Lon).refine(atMost2dp, 'at most 2 decimals'),
})
export const AirResponse = z.object({
  location: z.object({ lat: z.number(), lon: z.number(), label: z.string() }),
  now: z.object({
    aqi: z.number().nullable(),
    band: Band,
    dominant: z.string().nullable(),
    pm25: z.number().nullable(),
    source: SourceInfo,
  }),
  outlook: z.array(z.object({ time: z.string(), pm25: z.number(), band: Band })),
  cleanWindows: z.array(z.object({ start: z.string(), end: z.string(), meanPm25: z.number(), leastBad: z.boolean() })),
  weather: Weather.nullable(),
  /** Today's adjusted hourly PM2.5, IST hours 0–23: the series the plan's impacts used, so the browser What-If matches them. */
  today: z.array(z.number()).length(24).nullable(),
  updatedAt: z.string(),
})
export type AirResponse = z.infer<typeof AirResponse>

export const PlacesQuery = z.object({ q: z.string().trim().min(2).max(64) })
export const Place = z.object({ name: z.string(), admin1: z.string().nullable(), lat: z.number(), lon: z.number() })
export type Place = z.infer<typeof Place>
export const PlacesResponse = z.object({ places: z.array(Place).max(10) })

export const HealthResponse = z.object({
  ok: z.boolean(),
  version: z.string(),
  cpcbAgeMin: z.number().nullable(),
  aiAvailable: z.boolean(),
  aiReason: z.enum(['no_key', 'cap', 'auth']).nullable(),
})
export type HealthResponse = z.infer<typeof HealthResponse>

// ── POST /api/plan ──
export const PlanRequest = z.object({
  householdId: z.uuid(),
  date: IsoDate.optional(),
  lang: Lang,
  force: z.boolean().optional(),
})
export const PlanItem = z.object({
  actionId: z.string(),
  kind: z.enum(['do', 'avoid']),
  text: z.string(),
  why: z.string(),
  impact: Impact,
  when: z.object({ start: z.string(), end: z.string() }).optional(),
})
export type PlanItem = z.infer<typeof PlanItem>
export const PlanResponse = z.object({
  planId: z.string().nullable(),
  generatedBy: z.enum(['gemini', 'rules']),
  model: z.string().nullable(),
  generatedAt: z.string(),
  fallbackReason: FallbackReason.nullable(),
  aiAvailable: z.boolean(),
  cached: z.boolean(),
  air: z.object({ band: Band, aqi: z.number().nullable() }),
  headline: z.string(),
  members: z.array(
    z.object({
      memberId: z.string(),
      summary: z.string(),
      budget: z.object({ cigToday: z.number(), ugToday: z.number(), twa: z.number() }),
      slots: z.array(z.object({ slot: Slot, items: z.array(PlanItem) })),
    }),
  ),
  household: z.array(z.object({ actionId: z.string(), text: z.string(), why: z.string(), impact: Impact })),
})
export type PlanResponse = z.infer<typeof PlanResponse>

// ── POST /api/room-coach ──
export const RoomCoachRequest = z.object({ householdId: z.uuid(), roomId: z.uuid().optional(), lang: Lang })
export const RoomCoachResponse = z.object({
  generatedBy: z.enum(['gemini', 'rules']),
  fallbackReason: FallbackReason.nullable(),
  aiAvailable: z.boolean(),
  rooms: z.array(
    z.object({
      roomId: z.string(),
      name: z.string(),
      kind: z.string(),
      indoorPm25Now: z.number(),
      band: Band,
      minutesToSafe: z.number().nullable(), // null = can't reach a safe level today
      ventilateNow: z.boolean(),
      ventilateReason: z.string(),
      bestVentilationHour: z.string().nullable(),
      explanation: z.string(),
      tips: z.array(z.object({ actionId: z.string(), text: z.string(), impact: Impact })),
    }),
  ),
})
export type RoomCoachResponse = z.infer<typeof RoomCoachResponse>

// ── POST /api/ask ──
export const AskTool = z.enum(['get_air_now', 'get_outlook', 'get_household', 'simulate_choice'])
export const AskRequest = z.object({
  householdId: z.uuid(),
  message: z.string().trim().min(1).max(1000),
  history: z.array(z.object({ role: z.enum(['user', 'model']), text: z.string().max(1000) })).max(10),
  lang: Lang,
})
export const AskResponse = z.object({
  answer: z.string().nullable(),
  fallbackReason: FallbackReason.nullable(),
  refusal: z.enum(['off_topic', 'diagnosis']).nullable(),
  toolsUsed: z.array(AskTool),
  sources: z.array(SourceInfo),
})
export type AskResponse = z.infer<typeof AskResponse>

// ── RFC 9457 problem+json ──
export const Problem = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string(),
  code: ProblemCode,
  fix: z.string(),
  retryAfter: z.number().optional(),
  issues: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  requestId: z.string(),
})
export type Problem = z.infer<typeof Problem>
