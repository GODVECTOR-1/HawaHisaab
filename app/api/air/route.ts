import { AirQuery } from '@/lib/core/schemas'
import { getAir } from '@/lib/server/air'
import { withRoute } from '@/lib/server/route'

/** API.md GET /api/air?lat&lon (public, 120/h per IP): AQI now, the adjusted 48 h outlook, clean windows and weather. */
export const GET = withRoute({ auth: 'none', limit: { perHour: 120 }, input: AirQuery }, async ({ input, log }) => {
  const { air, source } = await getAir(input.lat, input.lon, new Date())
  log.source = source
  return Response.json(air, { headers: { 'cache-control': 'public, max-age=300' } })
})
