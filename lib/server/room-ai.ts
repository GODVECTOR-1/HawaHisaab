import 'server-only'
import { Type, type Schema } from '@google/genai'
import { z } from 'zod'
import { asciiDigits, inDevanagari, LANG_ERROR, numbersAllowed } from './plan-ai'

// Room Coach prompt, response schema and validator (docs/AI.md §2, §4). lib/core computes every room number;
// Gemini only explains them and picks tips from the room's allowlist.

export const ROOM_PROMPT_V = 'room-v2'

export const ROOM_SYSTEM = `You are HawaHisaab's Room Coach, a calm, practical guide to indoor air for Indian families.
You receive JSON with each room's indoor air state, ALREADY calculated by the app, and the indoor actions that fit each room.

Rules:
1. For every room, write "explanation": one or two short sentences on why the room's air is where it is (windows, purifier, outdoor air) and what to do now. Start it with the room's "name" written exactly as given (for example "Bedroom: …" or "Dadi's room …"), also when writing Hindi; never say "this room" or "the room" instead.
2. Tips: up to 3 per room, ONLY from that room's candidateActions or householdActions, by "actionId". Never invent actions.
3. NEVER write numbers for AQI, PM2.5, minutes, durations or percentages. The app shows those next to your text. Clock times from the input are allowed, and so are the names PM2.5, PM10, N95 and CO2.
4. If ventilateNow is true, say that opening the windows helps now; if false, say to keep them shut, and mention bestVentilationHour when there is one.
5. If minutesToSafe is null, say gently that the room will not reach a safe level today with the windows shut, and point to the tips.
6. Tone: reassuring and specific, no fear words like "deadly" or "toxic". Not medical advice.
7. Write in the language given by "lang" ("en" = English, "hi" = simple everyday Hindi in Devanagari, with ASCII digits for clock times).
8. Output must match the JSON schema exactly.`

/** What the server sends: positional room keys (r1… in sort order), never database ids. */
export interface RoomCoachInput {
  lang: 'en' | 'hi'
  air: { band: string }
  sources: { cookingFuel: string; indoorSources: string[] }
  rooms: {
    key: string
    name: string
    kind: string
    indoorPm25Now: number
    band: string
    minutesToSafe: number | null
    ventilateNow: boolean
    bestVentilationHour: string | null
    hasPurifier: boolean
    windowHabit: string
    candidateActions: { id: string; label: string }[]
  }[]
  householdActions: { id: string; label: string }[]
}

export const AiRooms = z.object({
  rooms: z.array(
    z.object({
      key: z.string(),
      explanation: z.string().min(1).max(220),
      tips: z.array(z.object({ actionId: z.string(), text: z.string().min(1).max(90) })).max(3),
    }),
  ),
})
export type AiRooms = z.output<typeof AiRooms>

const str = (maxLength: number): Schema => ({ type: Type.STRING, maxLength: String(maxLength) })
/** Lowercase with typographic apostrophes made straight (Gemini writes Dadi’s for Dadi's). */
const plain = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'")

/** responseSchema mirroring AiRooms, with keys and actionIds constrained to the input's. */
export function roomSchema(input: RoomCoachInput): Schema {
  const ids = [
    ...new Set([
      ...input.rooms.flatMap(r => r.candidateActions.map(a => a.id)),
      ...input.householdActions.map(a => a.id),
    ]),
  ]
  const tip: Schema = {
    type: Type.OBJECT,
    properties: { actionId: ids.length ? { type: Type.STRING, enum: ids } : { type: Type.STRING }, text: str(90) },
    required: ['actionId', 'text'],
  }
  const room: Schema = {
    type: Type.OBJECT,
    properties: {
      key: { type: Type.STRING, enum: input.rooms.map(r => r.key) },
      explanation: str(220),
      tips: { type: Type.ARRAY, items: tip, maxItems: '3' },
    },
    required: ['key', 'explanation', 'tips'],
  }
  return { type: Type.OBJECT, properties: { rooms: { type: Type.ARRAY, items: room } }, required: ['rooms'] }
}

/**
 * Checks a Gemini Room Coach answer: shape, every room key present once, each explanation naming its room, tips
 * from that room's allowlist, and the number rule (room names may hold digits, so they are set aside first).
 * Any room failing fails the whole answer.
 */
export function validateRooms(
  raw: unknown,
  input: RoomCoachInput,
): { ok: true; value: AiRooms } | { ok: false; errors: string[] } {
  const parsed = AiRooms.safeParse(raw)
  if (!parsed.success)
    return { ok: false, errors: parsed.error.issues.slice(0, 5).map(i => `${i.path.join('.')}: ${i.message}`) }
  const errors: string[] = []
  const household = input.householdActions.map(a => a.id)
  const withoutNames = (s: string) => input.rooms.reduce((t, r) => t.split(r.name).join(' '), s)
  const check = (where: string, s: string) => {
    if (!numbersAllowed(withoutNames(s)))
      errors.push(`${where}: no numbers except clock times and PM2.5, PM10, N95, CO2`)
  }
  const seen = new Set<string>()
  for (const out of parsed.data.rooms) {
    const room = input.rooms.find(r => r.key === out.key)
    if (!room || seen.has(out.key)) {
      errors.push(`rooms: unknown or repeated key ${out.key}`)
      continue
    }
    seen.add(out.key)
    if (!plain(out.explanation).includes(plain(room.name)))
      errors.push(`${out.key}.explanation: name the room "${room.name}" exactly`)
    check(`${out.key}.explanation`, out.explanation)
    const allowed = new Set([...room.candidateActions.map(a => a.id), ...household])
    for (const tip of out.tips) {
      if (!allowed.has(tip.actionId))
        errors.push(`${out.key}: actionId ${tip.actionId} is not in this room's candidateActions or householdActions`)
      check(`${out.key}.${tip.actionId}.text`, tip.text)
    }
  }
  for (const room of input.rooms) if (!seen.has(room.key)) errors.push(`rooms: ${room.key} is missing`)
  const all = parsed.data.rooms.flatMap(r => [r.explanation, ...r.tips.map(t => t.text)])
  if (input.lang === 'hi' && !inDevanagari(withoutNames(all.join(' ')))) errors.push(LANG_ERROR)
  if (errors.length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      rooms: parsed.data.rooms.map(r => ({
        ...r,
        explanation: asciiDigits(r.explanation),
        tips: r.tips.map(t => ({ ...t, text: asciiDigits(t.text) })),
      })),
    },
  }
}
