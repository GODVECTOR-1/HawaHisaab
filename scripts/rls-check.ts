// npm run check:rls: two anonymous sessions against the real Supabase project in .env.local (TRD §9, Database).
// B must not select, update, delete or re-parent into A's rows; create_household twice returns one household.
// Run after AG-6 and before each S-N. Leaves two anonymous users in Auth (no service key exists to delete them); their data is deleted.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

process.loadEnvFile('.env.local')
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ''
if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local')

type Table = 'households' | 'members' | 'rooms' | 'plans'
const CHILDREN = ['members', 'rooms', 'plans'] as const
/** A harmless column per table for the update attempts. */
const EDIT: Record<Table, Record<string, string>> = {
  households: { name: 'hacked' },
  members: { nickname: 'hacked' },
  rooms: { name: 'hacked' },
  plans: { lang: 'hi' },
}

let failures = 0
function check(name: string, pass: boolean): void {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}`)
  if (!pass) failures++
}

const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

async function signIn(): Promise<SupabaseClient> {
  const db = client()
  const { error } = await db.auth.signInAnonymously()
  if (error)
    throw new Error(
      `Anonymous sign-in failed (${error.code ?? error.status}). Enable it in Supabase → Authentication → Sign In / Providers.`,
    )
  return db
}

async function createHousehold(db: SupabaseClient, name: string): Promise<string> {
  const payload = {
    name,
    lat: 28.61,
    lon: 77.21,
    members: [{ nickname: 'Check', avatar: '🧪', ageGroup: '18_59' }],
    rooms: [{ name: 'Bedroom', kind: 'bedroom', areaM2: 12 }],
  }
  const { data, error } = await db.rpc('create_household', { payload })
  if (error || typeof data !== 'string')
    throw new Error(
      `create_household failed (${error?.code ?? 'no id'}). Has supabase/migrations/0001_init.sql been run?`,
    )
  return data
}

/** Every row id of one household, by table (adds a plan row so plans are covered too). */
async function rowsOf(db: SupabaseClient, householdId: string): Promise<Record<Table, string>> {
  const plan = {
    household_id: householdId,
    for_date: '2026-01-01',
    lang: 'en',
    input_hash: 'rls-check',
    generated_by: 'rules',
    plan: {},
  }
  const { error } = await db.from('plans').insert(plan)
  if (error) throw new Error(`plans insert failed (${error.code})`)
  const ids = { households: householdId } as Record<Table, string>
  for (const table of CHILDREN) {
    const { data } = await db.from(table).select('id').eq('household_id', householdId).limit(1).single()
    if (!data) throw new Error(`no ${table} row for the household`)
    ids[table] = data.id
  }
  return ids
}

const count = async (db: SupabaseClient, table: Table, column: string, value: string) =>
  (await db.from(table).select('id').eq(column, value)).data?.length ?? 0
/** An attempt is blocked when it errors or touches no rows. */
const blocked = (r: { data: unknown[] | null; error: unknown }) => r.error !== null || (r.data?.length ?? 0) === 0

async function main(): Promise<void> {
  const a = await signIn()
  const b = await signIn()
  let hidA = ''
  let hidB = ''
  try {
    hidA = await createHousehold(a, 'RLS check A')
    check(
      'create_household twice returns the same household',
      (await createHousehold(a, 'RLS check A, retry')) === hidA,
    )
    hidB = await createHousehold(b, 'RLS check B')
    const rowsA = await rowsOf(a, hidA)
    const rowsB = await rowsOf(b, hidB)
    check('no session reads no households', (await count(client(), 'households', 'id', hidA)) === 0)

    for (const [table, id] of Object.entries(rowsA) as [Table, string][]) {
      check(`A reads its own ${table} row`, (await count(a, table, 'id', id)) === 1)
      check(`B can't select A's ${table} row`, (await count(b, table, 'id', id)) === 0)
      check(
        `B can't update A's ${table} row`,
        blocked(await b.from(table).update(EDIT[table]).eq('id', id).select('id')),
      )
      check(`B can't delete A's ${table} row`, blocked(await b.from(table).delete().eq('id', id).select('id')))
      check(`A's ${table} row survived`, (await count(a, table, 'id', id)) === 1)
    }
    for (const table of CHILDREN) {
      check(
        `B can't move its ${table} row into A's household`,
        blocked(await b.from(table).update({ household_id: hidA }).eq('id', rowsB[table]).select('id')),
      )
      check(
        `B can't move A's ${table} row into B's household`,
        blocked(await b.from(table).update({ household_id: hidB }).eq('id', rowsA[table]).select('id')),
      )
      check(`A's household still has exactly one ${table} row`, (await count(a, table, 'household_id', hidA)) === 1)
    }
    check(
      "B can't insert a member into A's household",
      blocked(await b.from('members').insert({ household_id: hidA, nickname: 'x', age_group: '18_59' }).select('id')),
    )
  } finally {
    if (hidA) await a.from('households').delete().eq('id', hidA)
    if (hidB) await b.from('households').delete().eq('id', hidB)
    await Promise.all([a.auth.signOut(), b.auth.signOut()])
  }

  console.log(failures ? `\n${failures} check(s) failed` : '\nAll RLS checks passed')
  process.exitCode = failures ? 1 : 0
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exitCode = 1
})
