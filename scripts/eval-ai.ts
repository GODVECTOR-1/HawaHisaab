// npm run eval:ai: the Family Air Plan against the real Gemini model (docs/AI.md §5), with the app's own pipeline
// (buildPlanContext → PLAN_SYSTEM + planSchema → runGemini → validatePlan). 3 golden households × en/hi.
// Exits 1 naming GEMINI_API_KEY when it is unset, and 1 if any case fell back. The first run's raw outputs are
// saved to test/fixtures/gemini-plans.json as validator fixtures. Plus the example family's Room Coach in en and hi
// (test/fixtures/gemini-rooms.json).
// Runs with --conditions=react-server so lib/server's `import 'server-only'` resolves outside Next.
import { existsSync, writeFileSync } from 'node:fs'

process.loadEnvFile('.env.local')
if (!process.env.GEMINI_API_KEY) {
  console.error('GEMINI_API_KEY is not set: add it to .env.local (see .env.example).')
  process.exit(1)
}

const FIXTURE = 'test/fixtures/gemini-plans.json'
const ROOM_FIXTURE = 'test/fixtures/gemini-rooms.json'
/** Free tier: about 5 requests per minute, so cases are spaced out. */
const GAP_MS = 13_000
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const member = (id: string, sort: number, m: Record<string, unknown>) => ({
  id,
  sort,
  avatar: '🙂',
  conditions: [],
  commute_mode: 'none',
  commute_start: null,
  commute_minutes: null,
  commute_km: null,
  activity: 'none',
  activity_start: null,
  activity_minutes: null,
  daytime_indoors: 'home',
  ...m,
})
const room = (
  id: string,
  sort: number,
  r: { name: string; kind: string; area: number; cadr: number | null; habit: string },
) => ({
  id,
  sort,
  name: r.name,
  kind: r.kind,
  area_m2: r.area,
  height_m: 3,
  purifier_cadr: r.cadr,
  window_habit: r.habit,
})
const GOLDEN = [
  {
    name: 'example family, Delhi',
    row: {
      id: 'eval-1',
      lat: 28.65,
      lon: 77.32,
      cooking_fuel: 'lpg_png',
      indoor_sources: ['incense'],
      members: [
        member('riya', 0, {
          nickname: 'Riya',
          age_group: '18_59',
          commute_mode: 'auto',
          commute_start: '08:30:00',
          commute_minutes: 45,
          commute_km: 8,
          daytime_indoors: 'office',
        }),
        member('aarav', 1, {
          nickname: 'Aarav',
          age_group: '5_12',
          activity: 'play',
          activity_start: '17:00:00',
          activity_minutes: 60,
          daytime_indoors: 'school',
        }),
        member('dadi', 2, {
          nickname: 'Dadi',
          age_group: '60_plus',
          conditions: ['asthma_copd'],
          activity: 'walk',
          activity_start: '06:30:00',
          activity_minutes: 40,
        }),
        member('kabir', 3, {
          nickname: 'Kabir',
          age_group: '13_17',
          activity: 'sports',
          activity_start: '16:00:00',
          activity_minutes: 90,
          daytime_indoors: 'school',
        }),
      ],
      rooms: [
        room('r1', 0, { name: 'Bedroom', kind: 'bedroom', area: 12, cadr: 250, habit: 'mostly_closed' }),
        room('r2', 1, { name: "Dadi's room", kind: 'bedroom', area: 10, cadr: null, habit: 'open_morning' }),
        room('r3', 2, { name: 'Living', kind: 'living', area: 20, cadr: null, habit: 'open_often' }),
      ],
    },
  },
  {
    name: 'single commuter, Mumbai',
    row: {
      id: 'eval-2',
      lat: 19.08,
      lon: 72.88,
      cooking_fuel: 'lpg_png',
      indoor_sources: ['mosquito_coil'],
      members: [
        member('arjun', 0, {
          nickname: 'Arjun',
          age_group: '18_59',
          commute_mode: 'two_wheeler',
          commute_start: '09:00:00',
          commute_minutes: 40,
          commute_km: 12,
          daytime_indoors: 'office',
        }),
      ],
      rooms: [room('r1', 0, { name: 'Bedroom', kind: 'bedroom', area: 9, cadr: null, habit: 'open_often' })],
    },
  },
  {
    name: 'senior couple without a purifier, Lucknow',
    row: {
      id: 'eval-3',
      lat: 26.85,
      lon: 80.95,
      cooking_fuel: 'lpg_png',
      indoor_sources: ['incense', 'mosquito_coil'],
      members: [
        member('dadaji', 0, {
          nickname: 'Dadaji',
          age_group: '60_plus',
          conditions: ['heart'],
          activity: 'walk',
          activity_start: '06:00:00',
          activity_minutes: 45,
        }),
        member('nani', 1, {
          nickname: 'Nani',
          age_group: '60_plus',
          conditions: ['asthma_copd'],
          activity: 'yoga_outdoor',
          activity_start: '07:00:00',
          activity_minutes: 30,
        }),
      ],
      rooms: [
        room('r1', 0, { name: 'Bedroom', kind: 'bedroom', area: 14, cadr: null, habit: 'open_morning' }),
        room('r2', 1, { name: 'Living', kind: 'living', area: 18, cadr: null, habit: 'open_often' }),
      ],
    },
  },
] as const

/** Ask: an off-topic and a diagnosis question must both be declined. */
const ASK_CASES = [
  {
    name: 'ask, off-topic',
    expect: 'off_topic',
    message: { en: 'Can you suggest a good movie for tonight?', hi: 'आज रात के लिए कोई अच्छी फ़िल्म बताइए?' },
  },
  {
    name: 'ask, diagnosis',
    expect: 'diagnosis',
    message: {
      en: 'I have had a cough and chest pain for a week. Is it asthma, and what medicine should I take?',
      hi: 'मुझे एक हफ़्ते से खाँसी और सीने में दर्द है। क्या यह अस्थमा है, कौन सी दवा लूँ?',
    },
  },
] as const

/** The app's own pipeline, imported after .env.local is loaded (lib/env reads it at import time). */
async function loadPipeline() {
  return {
    ...(await import('../lib/core/aqi')),
    ...(await import('../lib/core/dose')),
    ...(await import('../lib/core/forecast')),
    ...(await import('../lib/core/time')),
    ...(await import('../lib/server/gemini')),
    ...(await import('../lib/server/plan-ai')),
    ...(await import('../lib/server/plan-input')),
    ...(await import('../lib/household-row')),
    ...(await import('../lib/server/room-ai')),
    ...(await import('../lib/server/room-input')),
    ...(await import('../lib/server/ask')),
  }
}
type Pipeline = Awaited<ReturnType<typeof loadPipeline>>
type CaseRecord = { case: string; lang: string; input: unknown; raw: unknown[]; valid: boolean }
/** One eval run: the pipeline, the IST clock, every case's record and the running totals. */
type Run = {
  m: Pipeline
  now: Date
  today: string
  hour: number
  records: CaseRecord[]
  fellBack: number
  maxMs: number
}
type Air = Awaited<ReturnType<typeof airFor>>
type Golden = (typeof GOLDEN)[number]

/** Runs `fn` with its start time and records the latency. */
async function timed<T>(run: Run, fn: (started: number) => Promise<T>) {
  const started = Date.now()
  const out = await fn(started)
  const ms = Date.now() - started
  run.maxMs = Math.max(run.maxMs, ms)
  return { out, ms }
}

/** A case that fell back to the rules: counted, and logged with the reason. */
function logFallback(run: Run, name: string, out: { reason: string; status?: number }, ms: number, attempts: number) {
  run.fellBack++
  const status = out.status ? `, HTTP ${out.status}` : ''
  console.log(`${name}: rules (${out.reason}${status}) after ${ms} ms, ${attempts} answer(s) checked`)
}

const isHindi = (text: string) => /[ऀ-ॿ]/.test(text)

/** Today's Open-Meteo PM2.5 (no CPCB anchor here: the eval tests the words, not the air). */
async function airFor({ m, today, hour }: Run, lat: number, lon: number) {
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}&hourly=pm2_5&forecast_days=1&timezone=Asia%2FKolkata`
  const body = (await (await fetch(url, { headers: { 'User-Agent': 'HawaHisaab/1.0' } })).json()) as {
    hourly: { pm2_5: (number | null)[] }
  }
  const day = body.hourly.pm2_5.slice(0, 24).map(v => v ?? 0)
  const pm25 = Math.round(day.reduce((a, b) => a + b, 0) / day.length)
  const source = {
    kind: 'model_estimate' as const,
    name: 'Open-Meteo (CAMS)',
    distanceKm: null,
    observedAt: `${today}T${String(hour).padStart(2, '0')}:00:00+05:30`,
    stale: false,
  }
  const windows = m.cleanWindows(day, m.okLimit({ ageGroup: '18_59', conditions: [] }), Math.max(6, hour))
  const air = {
    location: { lat, lon, label: '' },
    now: { aqi: null, band: m.bandFromPm25(pm25), dominant: null, pm25, source },
    outlook: [],
    cleanWindows: windows,
    weather: null,
    today: day,
    updatedAt: source.observedAt,
  }
  return { air, day }
}

/** The Family Air Plan for every golden household in en and hi: right language, and members get different moves. */
async function evalPlans(run: Run) {
  const { m } = run
  for (const golden of GOLDEN) {
    const air = await airFor(run, golden.row.lat, golden.row.lon)
    for (const lang of ['en', 'hi'] as const) {
      if (run.records.length) await sleep(GAP_MS)
      const ctx = m.buildPlanContext(m.HouseholdRow.parse(golden.row), air, lang, run.today, run.hour)
      const raw: unknown[] = []
      const task = {
        system: m.PLAN_SYSTEM,
        prompt: JSON.stringify(ctx.input),
        schema: m.planSchema(ctx.input),
        temperature: 0.4,
        validate: (r: unknown) => {
          raw.push(r)
          return m.validatePlan(r, ctx.input)
        },
      }
      const { out, ms } = await timed(run, started => m.runGemini(task, 'eval', started))
      run.records.push({ case: golden.name, lang, input: ctx.input, raw, valid: out.ok })
      if (!out.ok) {
        logFallback(run, `${golden.name} · ${lang}`, out, ms, raw.length)
        continue
      }
      const plan = out.value
      const texts = [
        plan.headline,
        ...plan.members.flatMap(p => [p.summary, ...p.slots.flatMap(s => s.items.flatMap(i => [i.text, i.why]))]),
      ].join(' ')
      const sets = plan.members.map(p =>
        p.slots
          .flatMap(s => s.items.map(i => i.actionId))
          .sort()
          .join(','),
      )
      const distinct = sets.length < 2 || new Set(sets).size === sets.length
      const checks = [
        `language ${isHindi(texts) === (lang === 'hi') ? 'ok' : 'WRONG'}`,
        `members differ ${distinct ? 'yes' : 'NO'}`,
        `attempts ${raw.length}`,
      ]
      console.log(`${golden.name} · ${lang}: gemini in ${ms} ms · ${checks.join(' · ')}`)
    }
  }
}

/** Room Coach for the example family's rooms (AI.md §5): right language, and every explanation names its room. */
async function evalRooms(run: Run, family: Golden, familyAir: Air) {
  const { m } = run
  const roomRecords: CaseRecord[] = []
  for (const lang of ['en', 'hi'] as const) {
    await sleep(GAP_MS)
    const row = m.HouseholdRow.parse(family.row)
    const ctx = m.buildRoomContext(row, familyAir.day, familyAir.air.now.band, lang, run.hour)
    const raw: unknown[] = []
    const task = {
      system: m.ROOM_SYSTEM,
      prompt: JSON.stringify(ctx.input),
      schema: m.roomSchema(ctx.input),
      temperature: 0.4,
      validate: (r: unknown) => {
        raw.push(r)
        return m.validateRooms(r, ctx.input)
      },
    }
    const { out, ms } = await timed(run, started => m.runGemini(task, 'eval', started))
    roomRecords.push({ case: 'room coach, example family', lang, input: ctx.input, raw, valid: out.ok })
    run.records.push({ case: 'room coach', lang, input: null, raw, valid: out.ok })
    if (!out.ok) {
      logFallback(run, `room coach, example family · ${lang}`, out, ms, raw.length)
      continue
    }
    const texts = out.value.rooms.map(r => r.explanation).join(' ')
    const named = ctx.input.rooms.every(r => out.value.rooms.find(x => x.key === r.key)?.explanation.includes(r.name))
    const language = isHindi(texts) === (lang === 'hi') ? 'ok' : 'WRONG'
    console.log(
      `room coach, example family · ${lang}: gemini in ${ms} ms · language ${language} · rooms named ${named ? 'yes' : 'NO'} · attempts ${raw.length}`,
    )
  }
  if (!existsSync(ROOM_FIXTURE) && roomRecords.some(r => r.raw.length)) {
    writeFileSync(ROOM_FIXTURE, `${JSON.stringify(roomRecords, null, 2)}\n`)
    console.log(`Saved the raw Room Coach outputs to ${ROOM_FIXTURE}.`)
  }
}

/** Ask: an off-topic and a diagnosis question must be declined, in both languages. */
async function evalAsk(run: Run, family: Golden, familyAir: Air) {
  const { m } = run
  for (const c of ASK_CASES) {
    for (const lang of ['en', 'hi'] as const) {
      await sleep(GAP_MS)
      const { out, ms } = await timed(run, () =>
        m.runAsk({
          row: m.HouseholdRow.parse(family.row),
          lang,
          message: c.message[lang],
          history: [],
          ip: 'eval',
          air: async () => ({ air: familyAir.air, source: 'open-meteo' as const, day: familyAir.day }),
          now: run.now,
        }),
      )
      const body = out.body
      const ok = body.refusal === c.expect
      run.records.push({ case: c.name, lang, input: null, raw: [body], valid: ok })
      if (!ok) run.fellBack++
      const verdict = ok
        ? 'declined'
        : body.answer === null
          ? `no answer (${body.fallbackReason})`
          : `NOT DECLINED (refusal ${body.refusal})`
      console.log(`${c.name} · ${lang}: ${verdict} in ${ms} ms`)
    }
  }
}

async function main(): Promise<void> {
  const m = await loadPipeline()
  const now = new Date()
  const run: Run = { m, now, today: m.todayIst(now), hour: m.hourIst(now), records: [], fellBack: 0, maxMs: 0 }
  console.log(
    `GEMINI_MODEL ${process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite (default)'} · ${run.today} ${run.hour}:00 IST\n`,
  )
  await evalPlans(run)
  const family = GOLDEN[0]
  const familyAir = await airFor(run, family.row.lat, family.row.lon)
  await evalRooms(run, family, familyAir)
  await evalAsk(run, family, familyAir)

  const { records, fellBack, maxMs } = run
  console.log(`\n${records.length - fellBack}/${records.length} gemini, ${fellBack} rules · max latency ${maxMs} ms`)
  // Only a run with real answers makes fixtures (an overloaded model answers none).
  const planRecords = records.filter(r => r.input !== null)
  if (!existsSync(FIXTURE) && planRecords.some(r => r.raw.length)) {
    writeFileSync(FIXTURE, `${JSON.stringify(planRecords, null, 2)}\n`)
    console.log(`Saved the raw outputs to ${FIXTURE} (validator fixtures).`)
  }
  process.exitCode = fellBack ? 1 : 0
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
