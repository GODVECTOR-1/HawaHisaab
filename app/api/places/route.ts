import { PlacesQuery } from '@/lib/core/schemas'
import { searchPlaces, UpstreamError } from '@/lib/server/openmeteo'
import { RouteError, withRoute } from '@/lib/server/route'

/** API.md GET /api/places?q= (public, 120/h per IP): Open-Meteo geocoding in India; independent of CPCB. */
export const GET = withRoute({ auth: 'none', limit: { perHour: 120 }, input: PlacesQuery }, async ({ input }) => {
  try {
    return Response.json(
      { places: await searchPlaces(input.q) },
      { headers: { 'cache-control': 'public, max-age=3600' } },
    )
  } catch (err) {
    if (!(err instanceof UpstreamError)) throw err
    throw new RouteError('PLACES_UNAVAILABLE', 'City search is unavailable right now.', {
      upstream: err.reason,
      retryAfter: 60,
    })
  }
})
