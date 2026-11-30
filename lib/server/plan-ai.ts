import 'server-only'
import { Type, type Schema } from '@google/genai'
import { z } from 'zod'
import { Slot } from '../core/schemas'

// Family Air Plan prompt, response schema and validator (docs/AI.md §1, §4). Gemini only writes words.

export const PROMPT_V = 'v3'

/** System prompt v3, verbatim from AI.md §1. */
export const PLAN_SYSTEM = `You are HawaHisaab, a calm, practical air-quality assistant for Indian families.
You receive JSON with live air data and, for each family member, a list of candidate actions whose impact has ALREADY been calculated by the app.

Rules:
1. Recommend ONLY actions from each member's candidateActions or householdActions. Refer to them by "actionId" and to members by "key". Never invent actions.
2. NEVER write numbers for AQI, PM2.5, cigarettes, doses, durations or percentages. The app shows those next to your text. Clock times from the input are allowed, and so are the names PM2.5, PM10, N95 and CO2.
3. Personalise: two members must not get the same advice unless it truly fits both. Prioritise by sensitivity.
4. Every item has "why": one short sentence linking the action to this person's situation (age, condition, routine, time of day).
5. Cover all three themes across the plan when candidates exist: low-emission routine, indoor air, sustainable alternative.
6. Tone: reassuring, specific, no fear words like "deadly" or "toxic". Not medical advice; for symptoms say to consult a doctor.
7. Write in the language given by "lang" ("en" = English, "hi" = simple everyday Hindi in Devanagari, with ASCII digits for clock times).
8. Output must match the JSON schema exactly.`

/** What the server sends: positional keys only, never database ids (AI.md §1). */
export interface PlanInput {
  lang: 'en' | 'hi'
  today: string
  air: { band: string; source: string; observedAt: string }
  cleanWindows: { start: string; end: string; leastBad: boolean }[]
  worstHours: string[]
  members: {
    key: string
    nickname: string
    ageGroup: string
    conditions: string[]
    sensitivity: number
    routine: {
      commute: string
      commuteStart: string | null
      activity: string
      activityStart: string | null
      daytime: string
    }
    candidateActions: { id: string; area: string; label: string }[]
  }[]
  householdActions: { id: string; area: string; label: string }[]
}

const Item = z.object({
  actionId: z.string(),
  kind: z.enum(['do', 'avoid']),
  text: z.string().min(1).max(90),
  why: z.string().min(1).max(140),
})
export const AiPlan = z.object({
  headline: z.string().min(1).max(120),
  members: z.array(
    z.object({
      key: z.string(),
      summary: z.string().min(1).max(160),
      slots: z.array(z.object({ slot: Slot, items: z.array(Item).max(3) })).max(3),
    }),
  ),
  household: z.array(Item.omit({ kind: true })).max(4),
})
export type AiPlan = z.output<typeof AiPlan>

const str = (maxLength: number): Schema => ({ type: Type.STRING, maxLength: String(maxLength) })
/** responseSchema mirroring AiPlan, with actionId constrained to the union of candidate ids. */
export function planSchema(input: PlanInput): Schema {
  const ids = [
    ...new Set([
      ...input.members.flatMap(m => m.candidateActions.map(a => a.id)),
      ...input.householdActions.map(a => a.id),
    ]),
  ]
  const actionId: Schema = ids.length ? { type: Type.STRING, enum: ids } : { type: Type.STRING }
  const item = (withKind: boolean): Schema => ({
    type: Type.OBJECT,
    properties: {
      actionId,
      ...(withKind ? { kind: { type: Type.STRING, enum: ['do', 'avoid'] } } : {}),
      text: str(90),
      why: str(140),
    },
    required: withKind ? ['actionId', 'kind', 'text', 'why'] : ['actionId', 'text', 'why'],
  })
  const slot: Schema = {
    type: Type.OBJECT,
    properties: {
      slot: { type: Type.STRING, enum: [...Slot.options] },
      items: { type: Type.ARRAY, items: item(true), maxItems: '3' },
    },
    required: ['slot', 'items'],
  }
  const member: Schema = {
    type: Type.OBJECT,
    properties: {
      key: { type: Type.STRING, enum: input.members.map(m => m.key) },
      summary: str(160),
      slots: { type: Type.ARRAY, items: slot, maxItems: '3' },
    },
    required: ['key', 'summary', 'slots'],
  }
  return {
    type: Type.OBJECT,
    properties: {
      headline: str(120),
      members: { type: Type.ARRAY, items: member },
      household: { type: Type.ARRAY, items: item(false), maxItems: '4' },
    },
    required: ['headline', 'members', 'household'],
    propertyOrdering: ['headline', 'members', 'household'],
  }
}

// ── the number rule (AI.md §4) ──
const DEVANAGARI = /[०-९]/g
// The allowed names, also as Hindi writes them in Devanagari (एन95, पीएम2.5, पीएम10, सीओ2; seen live in the AG-8 eval).
const TOKENS = /PM2\.5|PM10|N95|CO2|पीएम\s?2\.5|पीएम\s?10|एन\s?95|सीओ\s?2/gi
const CLOCKS = [
  /\b(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s?(?:am|pm|a\.m\.|p\.m\.)/gi, // 7 am, 7:30 pm
  /\b(?:[01]?\d|2[0-3]):[0-5]\d(?:\s?बजे)?/g, // 07:00, 7:30 बजे
  /\b(?:[01]?\d|2[0-3])\s?बजे/g, // 7 बजे
]
/** Devanagari digits → ASCII (०–९ → 0–9). */
export const asciiDigits = (text: string) => text.replace(DEVANAGARI, d => String(d.charCodeAt(0) - 0x0966))
/** True when the only digits left are in the allowed tokens and clock forms. */
/** A "hi" answer has to be in Devanagari: the eval caught a Hindi request answered in English. */
export const LANG_ERROR = 'lang is "hi": write every text in simple Hindi in Devanagari'
export const inDevanagari = (text: string): boolean => /[ऀ-ॿ]/.test(text)

export function numbersAllowed(text: string): boolean {
  const rest = CLOCKS.reduce((t, re) => t.replace(re, ' '), asciiDigits(text).replace(TOKENS, ' '))
  return !/\p{Nd}/u.test(rest)
}

/**
 * Parses and checks a Gemini plan: zod shape, every member key present once, every actionId in that member's
 * candidates (or the household set), and the number rule on every text. Any member failing fails the whole plan.
 * Texts come back with ASCII digits.
 */
export function validatePlan(
  raw: unknown,
  input: PlanInput,
): { ok: true; value: AiPlan } | { ok: false; errors: string[] } {
  const parsed = AiPlan.safeParse(raw)
  if (!parsed.success)
    return { ok: false, errors: parsed.error.issues.slice(0, 5).map(i => `${i.path.join('.')}: ${i.message}`) }
  const plan = parsed.data
  const errors: string[] = []
  const household = new Set(input.householdActions.map(a => a.id))
  const text = (where: string, value: string) => {
    if (!numbersAllowed(value)) errors.push(`${where}: no numbers except clock times and PM2.5, PM10, N95, CO2`)
  }
  text('headline', plan.headline)
  const seen = new Set<string>()
  for (const m of plan.members) {
    const member = input.members.find(x => x.key === m.key)
    if (!member || seen.has(m.key)) errors.push(`members: unknown or repeated key ${m.key}`)
    seen.add(m.key)
    const allowed = new Set([...(member?.candidateActions.map(a => a.id) ?? []), ...household])
    text(`${m.key}.summary`, m.summary)
    for (const item of m.slots.flatMap(s => s.items)) {
      if (!allowed.has(item.actionId))
        errors.push(`${m.key}: actionId ${item.actionId} is not in this member's candidateActions`)
      text(`${m.key}.${item.actionId}.text`, item.text)
      text(`${m.key}.${item.actionId}.why`, item.why)
    }
  }
  for (const member of input.members) if (!seen.has(member.key)) errors.push(`members: ${member.key} is missing`)
  for (const item of plan.household) {
    if (!household.has(item.actionId)) errors.push(`household: actionId ${item.actionId} is not in householdActions`)
    text(`household.${item.actionId}.text`, item.text)
    text(`household.${item.actionId}.why`, item.why)
  }
  const all = [
    plan.headline,
    ...plan.members.flatMap(m => [m.summary, ...m.slots.flatMap(s => s.items.flatMap(i => [i.text, i.why]))]),
  ]
  if (input.lang === 'hi' && !inDevanagari(all.join(' '))) errors.push(LANG_ERROR)
  if (errors.length) return { ok: false, errors }
  const fix = (s: string) => asciiDigits(s)
  return {
    ok: true,
    value: {
      headline: fix(plan.headline),
      members: plan.members.map(m => ({
        ...m,
        summary: fix(m.summary),
        slots: m.slots.map(s => ({ ...s, items: s.items.map(i => ({ ...i, text: fix(i.text), why: fix(i.why) })) })),
      })),
      household: plan.household.map(i => ({ ...i, text: fix(i.text), why: fix(i.why) })),
    },
  }
}
