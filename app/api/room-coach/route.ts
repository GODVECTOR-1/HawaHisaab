import { ipAddress } from '@vercel/functions'
import { RoomCoachRequest, type FallbackReason, type RoomCoachResponse } from '@/lib/core/schemas'
import { hourIst } from '@/lib/core/time'
import { HOUSEHOLD_SELECT, HouseholdRow } from '@/lib/household-row'
import { getAir } from '@/lib/server/air'
import { aiAvailable } from '@/lib/server/gemini'
import { Fallback, sharedGemini } from '@/lib/server/shared-gemini'
import { ROOM_PROMPT_V, ROOM_SYSTEM, roomSchema, validateRooms, type AiRooms } from '@/lib/server/room-ai'
import { buildRoomContext, rulesRooms, toRoomsResponse } from '@/lib/server/room-input'
import { RouteError, withRoute } from '@/lib/server/route'

export const maxDuration = 30

/** API.md POST /api/room-coach: per room, lib/core numbers plus Gemini's explanation and tips (rules on any failure). */
export const POST = withRoute(
  { auth: 'required', limit: { perHour: 240 }, input: RoomCoachRequest },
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
    if (input.roomId && !row.rooms.some(r => r.id === input.roomId))
      throw new RouteError('NOT_FOUND', 'Room not found.')
    const headers = { 'cache-control': 'private, no-store' }
    if (!row.rooms.length) {
      const empty: RoomCoachResponse = {
        generatedBy: 'rules',
        fallbackReason: null,
        aiAvailable: aiAvailable(),
        rooms: [],
      }
      return Response.json(empty, { headers })
    }

    const air = await getAir(row.lat, row.lon, now)
    if (!air.day) throw new RouteError('AIR_UNAVAILABLE', 'No PM2.5 data for this place right now.', { retryAfter: 60 })
    const ctx = buildRoomContext(row, air.day, air.air.now.band, input.lang, hourIst(now), input.roomId)
    const task = {
      system: ROOM_SYSTEM,
      prompt: JSON.stringify(ctx.input),
      schema: roomSchema(ctx.input),
      temperature: 0.4,
      validate: (raw: unknown) => validateRooms(raw, ctx.input),
    }

    let ai: AiRooms | null = null
    let cached = false
    let fallbackReason: FallbackReason | null = null
    let geminiStatus: number | undefined
    try {
      const out = await sharedGemini(['room-coach', ctx.hash, ROOM_PROMPT_V], task, ipAddress(request))
      ai = out.value
      cached = out.cached
    } catch (err) {
      if (!(err instanceof Fallback)) throw err
      fallbackReason = err.reason
      geminiStatus = err.status
    }

    Object.assign(log, {
      source: air.source,
      generatedBy: ai ? 'gemini' : 'rules',
      cached,
      ...(fallbackReason ? { fallbackReason } : {}),
      ...(geminiStatus ? { geminiStatus } : {}),
    })
    const body: RoomCoachResponse = {
      generatedBy: ai ? 'gemini' : 'rules',
      fallbackReason,
      aiAvailable: aiAvailable(),
      rooms: toRoomsResponse(ai ?? rulesRooms(ctx, input.lang), ctx, input.lang),
    }
    return Response.json(body, { headers })
  },
)
