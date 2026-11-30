import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { CandidateAction } from '../../lib/core/actions'
import {
  asciiDigits,
  LANG_ERROR,
  numbersAllowed,
  planSchema,
  validatePlan,
  type AiPlan,
  type PlanInput,
} from '../../lib/server/plan-ai'
import { rulesPlan } from '../../lib/server/plan-rules'

/** The value, or a thrown error when a test fixture is missing it (no non-null assertions). */
const at = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('missing fixture value')
  return value
}

const member = (key: string, nickname: string, ids: string[]): PlanInput['members'][number] => ({
  key,
  nickname,
  ageGroup: '18_59',
  conditions: [],
  sensitivity: 1,
  routine: { commute: 'auto', commuteStart: '08:30', activity: 'none', activityStart: null, daytime: 'office' },
  candidateActions: ids.map(id => ({ id, area: 'routine', label: id })),
})
const input: PlanInput = {
  lang: 'en',
  today: '2026-11-29',
  air: { band: 'very_poor', source: 'CPCB · Anand Vihar', observedAt: '2026-11-29T11:00:00+05:30' },
  cleanWindows: [{ start: '14:00', end: '16:00', leastBad: false }],
  worstHours: ['07:00-10:00'],
  members: [member('m1', 'Riya', ['commute_metro', 'mask_n95_commute']), member('m2', 'Dadi', ['outdoor_to_window'])],
  householdActions: [{ id: 'no_incense', area: 'indoor', label: 'Skip incense this week' }],
}
const item = (
  actionId: string,
  text = 'Take the metro at 08:30',
  why = 'Your auto ride is the dirtiest part of the day.',
) => ({
  actionId,
  kind: 'do' as const,
  text,
  why,
})
const plan = (over: Partial<AiPlan> = {}): AiPlan => ({
  headline: 'A calmer day for the family',
  members: [
    { key: 'm1', summary: 'Riya: switch the commute.', slots: [{ slot: 'morning', items: [item('commute_metro')] }] },
    {
      key: 'm2',
      summary: 'Dadi: walk later.',
      slots: [{ slot: 'afternoon', items: [item('outdoor_to_window', 'Walk at 2 pm instead')] }],
    },
  ],
  household: [{ actionId: 'no_incense', text: 'Skip incense', why: 'Less smoke indoors.' }],
  ...over,
})

describe('numbersAllowed (AI.md §4)', () => {
  it.each([
    'Leave at 7:30',
    'Walk at 7 am or 7:30 pm',
    'Go out 14:00-16:00',
    'शाम 7 बजे टहलें',
    'सुबह ७:३० बजे निकलें',
    'Wear an N95',
    'PM2.5 and PM10 are high',
    'Lower CO2',
  ])('allows %s', text => expect(numbersAllowed(text)).toBe(true))
  it.each([
    'AQI is 300',
    'That is 3 cigarettes',
    'Cuts exposure by 40%',
    '३ सिगरेट कम',
    'Walk for 30 minutes',
    'PM 2.5',
  ])('rejects %s', text => expect(numbersAllowed(text)).toBe(false))
  it('maps Devanagari digits to ASCII', () => expect(asciiDigits('७:३० बजे')).toBe('7:30 बजे'))
})

describe('validatePlan', () => {
  it('accepts a valid plan and returns ASCII digits', () => {
    const hindi = plan({ headline: 'शाम ७ बजे के बाद बाहर जाएँ' })
    const out = validatePlan(hindi, input)
    expect(out.ok && out.value.headline).toBe('शाम 7 बजे के बाद बाहर जाएँ')
  })

  it("rejects an actionId outside that member's candidates (household ids are allowed)", () => {
    const bad = plan()
    bad.members[1] = {
      key: 'm2',
      summary: 'Dadi',
      slots: [{ slot: 'morning', items: [item('commute_metro'), item('no_incense', 'Skip incense')] }],
    }
    const out = validatePlan(bad, input)
    expect(out.ok).toBe(false)
    expect(!out.ok && out.errors).toEqual(["m2: actionId commute_metro is not in this member's candidateActions"])
  })

  it('one failing member fails the whole plan; missing, unknown and repeated keys too', () => {
    expect(validatePlan(plan({ members: [at(plan().members[0])] }), input)).toMatchObject({
      ok: false,
      errors: ['members: m2 is missing'],
    })
    expect(validatePlan(plan({ members: [...plan().members, { key: 'm9', summary: 'x', slots: [] }] }), input).ok).toBe(
      false,
    )
    expect(
      validatePlan(plan({ members: [at(plan().members[0]), at(plan().members[0]), at(plan().members[1])] }), input).ok,
    ).toBe(false)
    const numbers = plan()
    at(numbers.members[1]).summary = 'Dadi saves 2 cigarettes'
    expect(validatePlan(numbers, input)).toMatchObject({
      ok: false,
      errors: ['m2.summary: no numbers except clock times and PM2.5, PM10, N95, CO2'],
    })
  })

  it('a Hindi request answered in English fails', () => {
    expect(validatePlan(plan(), { ...input, lang: 'hi' })).toMatchObject({ ok: false, errors: [LANG_ERROR] })
  })

  it('rejects bad JSON shapes and over-long text', () => {
    expect(validatePlan(null, input).ok).toBe(false)
    expect(validatePlan(plan({ headline: 'x'.repeat(121) }), input).ok).toBe(false)
  })
})

describe('planSchema', () => {
  it('constrains actionId to the union of candidate ids and member keys to the input keys', () => {
    const s = planSchema(input)
    const memberSchema = s.properties?.members?.items
    const itemSchema = memberSchema?.properties?.slots?.items?.properties?.items?.items
    expect(itemSchema?.properties?.actionId?.enum).toEqual([
      'commute_metro',
      'mask_n95_commute',
      'outdoor_to_window',
      'no_incense',
    ])
    expect(memberSchema?.properties?.key?.enum).toEqual(['m1', 'm2'])
  })
})

describe('rulesPlan', () => {
  const impact = (deltaCig: number | null) => ({
    deltaCig,
    deltaPct: null,
    deltaUg: null,
    exposureQuantified: deltaCig !== null,
    co2Mode: 'none' as const,
    deltaCo2g: null,
    co2Direction: null,
  })
  const a = (
    id: CandidateAction['id'],
    deltaCig: number | null,
    start?: string,
    area: CandidateAction['area'] = 'routine',
  ): CandidateAction => ({
    id,
    area,
    label: `${id} label`,
    impact: impact(deltaCig),
    ...(start ? { when: { start, end: '23:00' } } : {}),
  })
  const members = [
    {
      key: 'm1',
      nickname: 'Riya',
      candidates: [
        a('mask_n95_commute', -0.2, '08:30'),
        a('commute_metro', -0.9, '08:30'),
        a('carpool', null, '08:30', 'sustainable'),
        a('wet_mop', null),
      ],
    },
    {
      key: 'm2',
      nickname: 'Aarav',
      candidates: [a('outdoor_to_indoor', -0.4, '17:00'), a('purifier_bedroom_night', -0.6, '21:00', 'indoor')],
    },
  ]
  const household = [a('wet_mop', null, undefined, 'indoor'), a('no_incense', null, undefined, 'indoor')]

  it('takes the top 3 by |Δcig|, slots them by clock time and names the member', () => {
    const out = rulesPlan(members, household, 'very_poor', ['07:00-10:00'], 'en')
    // Riya: metro (−0.9), N95 (−0.2), then carpool before wet_mop (both unquantified; stable order), all on the 08:30 commute.
    expect(out.members[0]?.slots.map(s => [s.slot, s.items.map(i => i.actionId)])).toEqual([
      ['morning', ['commute_metro', 'mask_n95_commute', 'carpool']],
    ])
    expect(out.members[0]?.slots[0]?.items[0]?.why).toContain('Riya')
    expect(out.members[1]?.slots.map(s => [s.slot, s.items.map(i => i.actionId)])).toEqual([
      ['evening', ['purifier_bedroom_night', 'outdoor_to_indoor']],
    ])
    expect(out.headline).toContain('very poor')
  })

  it('writes Hindi with ASCII clock times and the member name', () => {
    const out = rulesPlan(members, household, 'poor', ['07:00-10:00'], 'hi')
    const first = out.members[0]?.slots[0]?.items[0]
    expect(first?.text).toBe('08:30 बजे के सफ़र में मेट्रो लें')
    expect(first?.why).toContain('Riya')
    expect(out.headline).toContain('ख़राब')
    expect(out.household.map(i => i.actionId)).toEqual(['wet_mop', 'no_incense'])
  })
})

// Raw answers from the first `npm run eval:ai` against the real model. In each case every answer but the last was
// rejected (that is what triggered the retry); the last one gets the recorded verdict.
describe('recorded Gemini outputs (validator fixtures)', () => {
  const file = 'test/fixtures/gemini-plans.json'
  const records: { case: string; lang: string; input: PlanInput; raw: unknown[]; valid: boolean }[] = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : []
  it.skipIf(!records.length)('the validator gives every recorded answer its recorded verdict', () => {
    for (const r of records) {
      r.raw.forEach((answer, i) => {
        const expected = i === r.raw.length - 1 ? r.valid : false
        expect(validatePlan(answer, r.input).ok, `${r.case} · ${r.lang} · answer ${i + 1}`).toBe(expected)
      })
    }
  })
})

describe('numbersAllowed: Hindi spellings of the allowed names', () => {
  // Live eval, 29 Nov: gemini-3.5-flash-lite wrote "एन95 मास्क" in a Hindi plan and the whole plan fell back to rules.
  it('allows N95, PM2.5, PM10 and CO2 written with Devanagari letters', () => {
    expect(numbersAllowed('सुबह के सफर में एन95 मास्क पहनें।')).toBe(true)
    expect(numbersAllowed('पीएम2.5 और पीएम10 आज ज़्यादा है')).toBe(true)
    expect(numbersAllowed('सीओ2 कम होगा')).toBe(true)
  })
  it('still rejects other numbers in Hindi', () => {
    expect(numbersAllowed('आज 3 सिगरेट के बराबर')).toBe(false)
    expect(numbersAllowed('एन95 मास्क से ४० प्रतिशत कम')).toBe(false)
  })
})
