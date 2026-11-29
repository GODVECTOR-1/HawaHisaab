import { describe, expect, expectTypeOf, it } from 'vitest'
import type { z } from 'zod'
import * as S from '../../lib/core/schemas'
import type * as V0 from '../../lib/types'
import { exampleFamily } from './fixtures'

describe('inferred types equal v0 lib/types.ts', () => {
  it('matches every shared type (checked by tsc)', () => {
    expectTypeOf<S.Band>().toEqualTypeOf<V0.Band>()
    expectTypeOf<S.Lang>().toEqualTypeOf<V0.Lang>()
    expectTypeOf<S.FallbackReason>().toEqualTypeOf<V0.FallbackReason>()
    expectTypeOf<S.SourceInfo>().toEqualTypeOf<V0.SourceInfo>()
    expectTypeOf<S.Weather>().toEqualTypeOf<V0.Weather>()
    expectTypeOf<S.AirResponse>().toEqualTypeOf<V0.AirResponse>()
    expectTypeOf<S.Impact>().toEqualTypeOf<V0.Impact>()
    expectTypeOf<S.PlanItem>().toEqualTypeOf<V0.PlanItem>()
    expectTypeOf<S.PlanResponse>().toEqualTypeOf<V0.PlanResponse>()
    expectTypeOf<S.MemberDraft>().toEqualTypeOf<V0.MemberDraft>()
    expectTypeOf<S.RoomDraft>().toEqualTypeOf<V0.RoomDraft>()
    expectTypeOf<S.HouseholdDraft>().toEqualTypeOf<V0.HouseholdDraft>()
    // The schema narrows Problem.code from string to the ProblemCode enum.
    expectTypeOf<S.Problem>().toExtend<V0.Problem>()
    expectTypeOf<z.infer<typeof S.Problem>['code']>().toEqualTypeOf<S.ProblemCode>()
  })
})

describe('canRetry', () => {
  const retryable = ['timeout', 'upstream', 'invalid_output']
  it.each(S.FallbackReason.options)('%s', reason => {
    expect(S.canRetry(reason, true)).toBe(retryable.includes(reason))
    expect(S.canRetry(reason, false)).toBe(false)
  })
  it('a Gemini plan (null reason) never shows Retry', () => {
    expect(S.canRetry(null, true)).toBe(false)
  })
})

describe('validation', () => {
  it('accepts the example family', () => {
    expect(S.HouseholdDraft.parse(exampleFamily)).toEqual(exampleFamily)
  })
  it('mirrors the database limits', () => {
    expect(S.HouseholdDraft.safeParse({ ...exampleFamily, members: [] }).success).toBe(false)
    expect(S.HouseholdDraft.safeParse({ ...exampleFamily, lat: 40 }).success).toBe(false)
    expect(S.MemberDraft.safeParse({ ...exampleFamily.members[0], commuteStart: '8:30' }).success).toBe(false)
    expect(S.MemberDraft.safeParse({ ...exampleFamily.members[0], avatar: '👩‍👩‍👧‍👦👩‍👩‍👧‍👦' }).success).toBe(false)
  })
  it('air query: inside India, at most 2 decimals, coerced from strings', () => {
    expect(S.AirQuery.parse({ lat: '28.61', lon: '77.21' })).toEqual({ lat: 28.61, lon: 77.21 })
    expect(S.AirQuery.safeParse({ lat: '28.615', lon: '77.21' }).success).toBe(false)
    expect(S.AirQuery.safeParse({ lat: '51.5', lon: '-0.12' }).success).toBe(false)
  })
  it('request limits', () => {
    const householdId = '0b6f5a52-4c1e-4c3a-9f0e-1a2b3c4d5e01'
    expect(S.PlanRequest.safeParse({ householdId, lang: 'hi' }).success).toBe(true)
    expect(S.PlanRequest.safeParse({ householdId: 'h1', lang: 'en' }).success).toBe(false)
    expect(S.AskRequest.safeParse({ householdId, message: 'x'.repeat(1001), history: [], lang: 'en' }).success).toBe(false)
    expect(S.AskRequest.safeParse({ householdId, message: 'hi', history: new Array(11).fill({ role: 'user', text: 'q' }), lang: 'en' }).success).toBe(false)
    expect(S.PlacesQuery.safeParse({ q: 'd' }).success).toBe(false)
  })
  it('Impact CO₂ fields must agree with co2Mode', () => {
    const base = { deltaCig: -0.4, deltaPct: -10, deltaUg: -300, exposureQuantified: true }
    expect(S.Impact.safeParse({ ...base, co2Mode: 'qualitative', deltaCo2g: null, co2Direction: 'lower' }).success).toBe(true)
    expect(S.Impact.safeParse({ ...base, co2Mode: 'qualitative', deltaCo2g: -40, co2Direction: 'lower' }).success).toBe(false)
    expect(S.Impact.safeParse({ ...base, co2Mode: 'number', deltaCo2g: null, co2Direction: null }).success).toBe(false)
  })
})
