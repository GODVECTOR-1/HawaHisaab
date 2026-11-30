import { ipAddress } from '@vercel/functions'
import { AskRequest } from '@/lib/core/schemas'
import { HOUSEHOLD_SELECT, HouseholdRow } from '@/lib/household-row'
import { getAir, type Air } from '@/lib/server/air'
import { runAsk } from '@/lib/server/ask'
import { RouteError, withRoute } from '@/lib/server/route'

export const maxDuration = 30

/** API.md POST /api/ask (60/h per IP): Gemini function calling over the session's household; a failure → 200 with answer null. */
export const POST = withRoute(
  { auth: 'required', limit: { perHour: 60 }, input: AskRequest },
  async ({ input, supabase, request, log }) => {
    const { data, error } = await supabase
      .from('households')
      .select(HOUSEHOLD_SELECT)
      .eq('id', input.householdId)
      .maybeSingle()
    if (error) throw new RouteError('DB_UNAVAILABLE', 'Could not load the household.', { retryAfter: 5 })
    if (!data) throw new RouteError('NOT_FOUND', 'Household not found.') // also another sign-in's household (RLS)
    const row = HouseholdRow.parse(data)
    const now = new Date()
    let air: Promise<Air> | undefined
    const { body, status } = await runAsk({
      row,
      lang: input.lang,
      message: input.message,
      history: input.history,
      ip: ipAddress(request),
      air: () => (air ??= getAir(row.lat, row.lon, now)),
      now,
    })
    // Counts and codes only: never the question or the answer.
    Object.assign(log, {
      tools: body.toolsUsed.length,
      ...(body.fallbackReason ? { fallbackReason: body.fallbackReason } : {}),
      ...(body.refusal ? { refusal: body.refusal } : {}),
      ...(status ? { geminiStatus: status } : {}),
    })
    return Response.json(body, { headers: { 'cache-control': 'private, no-store' } })
  },
)
