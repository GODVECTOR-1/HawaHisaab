import { mockPlaces, placeLabel } from '@/lib/household'

// Mock of GET /api/places (API.md). The real route (Open-Meteo geocoding) replaces this body; the response shape stays.
export function GET(request: Request) {
  const query = new URL(request.url).searchParams.get('q')?.trim().slice(0, 64).toLowerCase() ?? ''
  const places = query.length < 2 ? [] : mockPlaces.filter(place => placeLabel(place).toLowerCase().includes(query)).slice(0, 10)
  return Response.json({ places })
}
