import { ipAddress } from '@vercel/functions'
import type { CandidateAction } from '@/lib/core/actions'
import type { SupabaseClient } from '@supabase/supabase-js'
import { PlanRequest, type FallbackReason, type Lang, type PlanResponse } from '@/lib/core/schemas'
import { hourIst, todayIst } from '@/lib/core/time'
import { getAir } from '@/lib/server/air'
import { aiAvailable } from '@/lib/server/gemini'
import { Fallback, sharedGemini } from '@/lib/server/shared-gemini'
import { AiPlan, PLAN_SYSTEM, PROMPT_V, planSchema, validatePlan } from '@/lib/server/plan-ai'
import { buildPlanContext, type PlanContext } from '@/lib/server/plan-input'
import { rulesPlan } from '@/lib/server/plan-rules'
import { loadHousehold } from '@/lib/server/household'
import { RouteError, withRoute } from '@/lib/server/route'

export const maxDuration = 30

/** The Gemini task for one plan input (AI.md §1, §4). */
const planTask = (ctx: PlanContext) => ({
  system: PLAN_SYSTEM,
  prompt: JSON.stringify(ctx.input),
  schema: planSchema(ctx.input),
  temperature: 0.4,
  validate: (raw: unknown) => validatePlan(raw, ctx.input),
})

/** Positional keys → this household's ids, with impacts, clock spans and budgets from lib/core (never from Gemini). */
function toResponse(plan: AiPlan, ctx: PlanContext): Pick<PlanResponse, 'headline' | 'members' | 'household'> {
  const householdById = new Map<string, CandidateAction>(ctx.household.map(a => [a.id, a]))
  return {
    headline: plan.headline,
    members: ctx.members.map(m => {
      const out = plan.members.find(x => x.key === m.key)
      const find = (id: string) => m.candidates.find(a => a.id === id) ?? householdById.get(id)
      const slots = (out?.slots ?? []).map(s => ({
        slot: s.slot,
        items: s.items.flatMap(i => {
          const a = find(i.actionId)
          return a ? [{ ...i, impact: a.impact, ...(a.when ? { when: a.when } : {}) }] : []
        }),
      }))
      return { memberId: m.id, summary: out?.summary ?? '', budget: m.budget, slots }
    }),
    household: plan.household.flatMap(i => {
      const a = householdById.get(i.actionId)
      return a ? [{ ...i, impact: a.impact }] : []
    }),
  }
}

type Got = { plan: AiPlan; model: string; generatedAt: string; planId: string | null; cached: boolean }
/** One household's plan for one date and one input (the hash covers everything the plan depends on). */
type PlanKey = { householdId: string; date: string; hash: string }

/** This household's stored Gemini plan for the same date and input, if there is a valid one. */
async function storedPlan(supabase: SupabaseClient, key: PlanKey): Promise<Got | null> {
  const { data: stored } = await supabase
    .from('plans')
    .select('id, model, plan, created_at')
    .eq('household_id', key.householdId)
    .eq('for_date', key.date)
    .eq('input_hash', key.hash)
    .maybeSingle()
  const plan = AiPlan.safeParse(stored?.plan)
  if (!stored || !plan.success) return null
  return {
    plan: plan.data,
    model: String(stored.model),
    generatedAt: String(stored.created_at),
    planId: String(stored.id),
    cached: true,
  }
}

/**
 * A plan from Gemini (shared across households with the same input), saved as this household's read cache; a
 * failed save never fails the request (PLAN T2). Throws Fallback when Gemini cannot answer.
 */
async function freshPlan(
  supabase: SupabaseClient,
  key: PlanKey,
  ctx: PlanContext,
  lang: Lang,
  caller: { ip: string | undefined; force: boolean | undefined },
): Promise<Got> {
  const fresh = await sharedGemini(['plan', key.hash, PROMPT_V], planTask(ctx), caller.ip, caller.force)
  const { data: saved } = await supabase
    .from('plans')
    .upsert(
      {
        household_id: key.householdId,
        for_date: key.date,
        lang,
        input_hash: key.hash,
        generated_by: 'gemini',
        model: fresh.model,
        plan: fresh.value,
      },
      { onConflict: 'household_id,for_date,input_hash' },
    )
    .select('id')
    .maybeSingle()
  return {
    plan: fresh.value,
    model: fresh.model,
    generatedAt: fresh.generatedAt,
    planId: saved ? String(saved.id) : null,
    cached: fresh.cached,
  }
}

/** Where the plan came from: Gemini (fresh or cached) or, when `got` is null, the rules. */
function provenance(got: Got | null, fallbackReason: FallbackReason | null, now: Date) {
  return {
    planId: got?.planId ?? null,
    generatedBy: got ? ('gemini' as const) : ('rules' as const),
    model: got?.model ?? null,
    generatedAt: got?.generatedAt ?? now.toISOString(),
    fallbackReason,
    aiAvailable: aiAvailable(),
    cached: got?.cached ?? false,
  }
}

/** API.md POST /api/plan: the Family Air Plan for the session's household. Gemini failure → 200 with the rules plan. */
export const POST = withRoute(
  { auth: 'required', limit: { perHour: 240 }, input: PlanRequest },
  async ({ input, supabase, request, log }) => {
    const now = new Date()
    const row = await loadHousehold(supabase, input.householdId)
    const air = await getAir(row.lat, row.lon, now)
    if (!air.day) throw new RouteError('AIR_UNAVAILABLE', 'No PM2.5 data for this place right now.', { retryAfter: 60 })
    const date = input.date ?? todayIst(now)
    const ctx = buildPlanContext(row, { air: air.air, day: air.day }, input.lang, date, hourIst(now))

    const key: PlanKey = { householdId: row.id, date, hash: ctx.hash }
    let got = input.force ? null : await storedPlan(supabase, key)
    let fallbackReason: FallbackReason | null = null
    let geminiStatus: number | undefined
    if (!got) {
      try {
        got = await freshPlan(supabase, key, ctx, input.lang, { ip: ipAddress(request), force: input.force })
      } catch (err) {
        if (!(err instanceof Fallback)) throw err
        fallbackReason = err.reason
        geminiStatus = err.status
      }
    }

    const plan =
      got?.plan ??
      rulesPlan(
        ctx.members.map(m => ({ key: m.key, nickname: m.member.nickname, candidates: m.candidates })),
        ctx.household,
        air.air.now.band,
        ctx.input.worstHours,
        input.lang,
      )
    const meta = provenance(got, fallbackReason, now)
    Object.assign(log, {
      source: air.source,
      generatedBy: meta.generatedBy,
      cached: meta.cached,
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(geminiStatus ? { geminiStatus } : {}),
    })
    const body: PlanResponse = {
      ...meta,
      air: { band: air.air.now.band, aqi: air.air.now.aqi },
      ...toResponse(plan, ctx),
    }
    return Response.json(body, { headers: { 'cache-control': 'private, no-store' } })
  },
)
