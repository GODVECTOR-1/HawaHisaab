import { ipAddress } from '@vercel/functions'
import type { CandidateAction } from '@/lib/core/actions'
import { PlanRequest, type FallbackReason, type PlanResponse } from '@/lib/core/schemas'
import { hourIst, todayIst } from '@/lib/core/time'
import { getAir } from '@/lib/server/air'
import { aiAvailable } from '@/lib/server/gemini'
import { Fallback, sharedGemini } from '@/lib/server/shared-gemini'
import { AiPlan, PLAN_SYSTEM, PROMPT_V, planSchema, validatePlan } from '@/lib/server/plan-ai'
import { HOUSEHOLD_SELECT, HouseholdRow } from '@/lib/household-row'
import { buildPlanContext, type PlanContext } from '@/lib/server/plan-input'
import { rulesPlan } from '@/lib/server/plan-rules'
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

/** API.md POST /api/plan: the Family Air Plan for the session's household. Gemini failure → 200 with the rules plan. */
export const POST = withRoute(
  { auth: 'required', limit: { perHour: 240 }, input: PlanRequest },
  async ({ input, supabase, request, log }) => {
    const now = new Date()
    const { data, error } = await supabase
      .from('households')
      .select(HOUSEHOLD_SELECT)
      .eq('id', input.householdId)
      .maybeSingle()
    if (error) throw new RouteError('DB_UNAVAILABLE', 'Could not load the household.', { retryAfter: 5 })
    if (!data) throw new RouteError('NOT_FOUND', 'Household not found.') // also another sign-in's household (RLS)
    const row = HouseholdRow.parse(data)
    const air = await getAir(row.lat, row.lon, now)
    if (!air.day) throw new RouteError('AIR_UNAVAILABLE', 'No PM2.5 data for this place right now.', { retryAfter: 60 })
    const date = input.date ?? todayIst(now)
    const ctx = buildPlanContext(row, { air: air.air, day: air.day }, input.lang, date, hourIst(now))

    let got: { plan: AiPlan; model: string; generatedAt: string; planId: string | null; cached: boolean } | null = null
    let fallbackReason: FallbackReason | null = null
    let geminiStatus: number | undefined
    if (!input.force) {
      const { data: stored } = await supabase
        .from('plans')
        .select('id, model, plan, created_at')
        .eq('household_id', row.id)
        .eq('for_date', date)
        .eq('input_hash', ctx.hash)
        .maybeSingle()
      const plan = AiPlan.safeParse(stored?.plan)
      if (stored && plan.success)
        got = {
          plan: plan.data,
          model: String(stored.model),
          generatedAt: String(stored.created_at),
          planId: String(stored.id),
          cached: true,
        }
    }
    if (!got) {
      try {
        const fresh = await sharedGemini(['plan', ctx.hash, PROMPT_V], planTask(ctx), ipAddress(request), input.force)
        // The per-household read cache; a failed write never fails the request (PLAN T2).
        const { data: saved } = await supabase
          .from('plans')
          .upsert(
            {
              household_id: row.id,
              for_date: date,
              lang: input.lang,
              input_hash: ctx.hash,
              generated_by: 'gemini',
              model: fresh.model,
              plan: fresh.value,
            },
            { onConflict: 'household_id,for_date,input_hash' },
          )
          .select('id')
          .maybeSingle()
        got = {
          plan: fresh.value,
          model: fresh.model,
          generatedAt: fresh.generatedAt,
          planId: saved ? String(saved.id) : null,
          cached: fresh.cached,
        }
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
    Object.assign(log, {
      source: air.source,
      generatedBy: got ? 'gemini' : 'rules',
      cached: got?.cached ?? false,
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(geminiStatus ? { geminiStatus } : {}),
    })
    const body: PlanResponse = {
      planId: got?.planId ?? null,
      generatedBy: got ? 'gemini' : 'rules',
      model: got?.model ?? null,
      generatedAt: got?.generatedAt ?? now.toISOString(),
      fallbackReason,
      aiAvailable: aiAvailable(),
      cached: got?.cached ?? false,
      air: { band: air.air.now.band, aqi: air.air.now.aqi },
      ...toResponse(plan, ctx),
    }
    return Response.json(body, { headers: { 'cache-control': 'private, no-store' } })
  },
)
