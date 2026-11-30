// "Use my location" for onboarding: the browser's fix, rounded to about 1 km, kept only inside India.

/** Two decimals of a degree, about 1 km: enough for the nearest station, and no more precise than needed. */
export const round2 = (degrees: number) => Math.round(degrees * 100) / 100

/** A rough box around India; a fix outside it is refused (the app's data covers India only). */
const INDIA = { latMin: 6, latMax: 38, lonMin: 68, lonMax: 98 }

export type Fix = { lat: number; lon: number } | 'denied' | 'outside'

/** The browser's location, or why there is none: no geolocation or a refusal is 'denied'. */
export function locateInIndia(geo: Geolocation | undefined = navigator.geolocation): Promise<Fix> {
  return new Promise(resolve => {
    if (!geo) return resolve('denied')
    geo.getCurrentPosition(
      ({ coords }) => {
        const lat = round2(coords.latitude)
        const lon = round2(coords.longitude)
        const inIndia = lat >= INDIA.latMin && lat <= INDIA.latMax && lon >= INDIA.lonMin && lon <= INDIA.lonMax
        resolve(inIndia ? { lat, lon } : 'outside')
      },
      () => resolve('denied'),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
    )
  })
}
