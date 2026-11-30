// C-1: live test of the CPCB real-time AQI feed on data.gov.in. Run: npx tsx scripts/cpcb-probe.ts
// Reads DATA_GOV_IN_API_KEY and CPCB_RESOURCE_ID from .env.local. The request URL carries the key, so it is built
// in pageUrl() only and never printed; output and the saved fixture are checked for the key before they leave.
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseCpcbLastUpdate, todayIst } from '../lib/core/time'

type CpcbRecord = Record<string, string | number | null>
const PAGE = 1000
const DEFAULT_RESOURCE = '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69'

process.loadEnvFile('.env.local')
const key = process.env.DATA_GOV_IN_API_KEY ?? ''
const resourceId = process.env.CPCB_RESOURCE_ID || DEFAULT_RESOURCE
const redact = (text: string) => (key ? text.split(key).join('***') : text)
const say = (...parts: unknown[]) =>
  console.log(redact(parts.map(p => (typeof p === 'string' ? p : JSON.stringify(p, null, 2))).join(' ')))

/** The only place the URL exists. */
const pageUrl = (offset: number) =>
  `https://api.data.gov.in/resource/${encodeURIComponent(resourceId)}?api-key=${encodeURIComponent(key)}&format=json&limit=${PAGE}&offset=${offset}`

async function main() {
  if (!key) throw new Error('DATA_GOV_IN_API_KEY is empty in .env.local')
  say(`resource ${resourceId}`)
  const bodies: unknown[] = []
  const records: CpcbRecord[] = []
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(pageUrl(offset), { headers: { 'User-Agent': 'HawaHisaab/1.0' } })
    const text = await res.text()
    if (text.includes(key)) throw new Error('the response contains the key; nothing saved')
    say(`page offset ${offset}: HTTP ${res.status}, ${Buffer.byteLength(text)} bytes`)
    if (!res.ok) {
      say(text.slice(0, 2000))
      process.exit(1)
    }
    const body = JSON.parse(text) as { records?: CpcbRecord[]; total?: number | string; field?: unknown }
    bodies.push(body)
    const page = body.records ?? []
    records.push(...page)
    if (page.length < PAGE || records.length >= Number(body.total)) break
  }
  if (!records.length) {
    say('no records returned:', bodies[0] ?? null)
    process.exit(1)
  }

  mkdirSync('test/fixtures', { recursive: true })
  writeFileSync('test/fixtures/cpcb-sample.json', JSON.stringify(bodies))

  const now = new Date()
  const distinct = (field: string) => [...new Set(records.map(r => String(r[field])))]
  const stamps = records.map(r => ({ raw: String(r.last_update), iso: parseCpcbLastUpdate(String(r.last_update)) }))
  const parsed = stamps
    .filter(s => s.iso)
    .map(s => s.iso as string)
    .sort()
  const today = parsed.filter(iso => iso.startsWith(todayIst(now))).length
  const na = records.filter(r => Object.values(r).some(v => v === 'NA')).length
  const num = (v: unknown) => (v === 'NA' || v === null || v === '' ? NaN : Number(v))
  // Records carry min_value/avg_value/max_value (the declared field names are pollutant_min/_avg/_max).
  const triples = records
    .map(r => [num(r.min_value), num(r.avg_value), num(r.max_value)] as const)
    .filter(t => t.every(Number.isFinite))
  const inside = triples.filter(([lo, avg, hi]) => lo <= avg && avg <= hi).length
  const position = triples.filter(([lo, , hi]) => hi > lo).map(([lo, avg, hi]) => (avg - lo) / (hi - lo))

  say('\n── summary ──')
  say(`total records: ${records.length} (API total ${String((bodies[0] as { total?: unknown }).total)})`)
  say(
    `distinct stations: ${distinct('station').length}, cities: ${distinct('city').length}, states: ${distinct('state').length}`,
  )
  say(`distinct pollutant_id: ${distinct('pollutant_id').join(', ')}`)
  say(`field names: ${Object.keys(records[0] ?? {}).join(', ')}`)
  say('declared fields:', (bodies[0] as { field?: unknown }).field ?? null)
  say(`last_update raw examples: ${[...new Set(stamps.map(s => s.raw))].slice(0, 3).join(' | ')}`)
  say(`last_update unparseable: ${stamps.length - parsed.length}; min ${parsed[0]} · max ${parsed[parsed.length - 1]}`)
  say(`now: ${now.toISOString()} UTC = ${todayIst(now)} IST; records with today's IST last_update: ${today}`)
  say(`records with an "NA" value: ${na}`)
  say(
    `min ≤ avg ≤ max in ${inside}/${triples.length}; mean (avg − min)/(max − min) = ${(position.reduce((a, b) => a + b, 0) / position.length).toFixed(2)}`,
  )
  say('3 sample records:', records.slice(0, 3))
  say(
    today >= 100
      ? "\nDONE: ≥ 100 records with today's last_update"
      : "\nNOT DONE: fewer than 100 records with today's last_update",
  )
}

main().catch((err: unknown) => {
  say(
    `probe failed: ${err instanceof Error ? `${err.message}${err.cause ? ` (${String((err.cause as { code?: unknown }).code ?? err.cause)})` : ''}` : String(err)}`,
  )
  process.exit(1)
})
