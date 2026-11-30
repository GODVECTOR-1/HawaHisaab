import { z } from 'zod'

// The environment, validated once. Keys equal .env.example (test/env.test.ts). Every secret is optional (the app
// degrades, labelled: no Gemini key → rules plans; no data.gov.in key → Open-Meteo); every non-secret has a code default.
// Server side only: next.config.ts imports it so `next build` and `next start` exit non-zero on ENV_INVALID.

const blank = (value: unknown) => (value === '' ? undefined : value)
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional())
const withDefault = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema)

export const EnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: optional(
    z.url({ protocol: /^https?$/, error: 'must be the project URL, e.g. https://<ref>.supabase.co' }),
  ),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optional(z.string().min(20, 'must be the anon public key')),
  GEMINI_API_KEY: optional(z.string().min(10, 'must be a Google AI Studio API key')),
  GEMINI_MODEL: withDefault(
    z
      .string()
      .regex(/^[a-z0-9.-]+$/, 'must be a model id like gemini-3.5-flash-lite')
      .refine(id => !/latest|preview|exp/.test(id), 'must be a pinned stable model id (no -latest, -preview or -exp)')
      .default('gemini-3.5-flash-lite'),
  ),
  GEMINI_DAILY_CAP: withDefault(
    z.coerce
      .number({ error: 'must be a whole number ≥ 0 (0 turns AI off)' })
      .int('must be a whole number ≥ 0 (0 turns AI off)')
      .min(0, 'must be a whole number ≥ 0 (0 turns AI off)')
      .default(15),
  ),
  DATA_GOV_IN_API_KEY: optional(z.string().min(10, 'must be a data.gov.in API key')),
  CPCB_RESOURCE_ID: withDefault(
    z.uuid('must be a data.gov.in resource id (a UUID)').default('3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69'),
  ),
  E2E_STUBS: withDefault(z.enum(['0', '1'], 'must be 1 or empty').default('0')),
})

const FIX =
  'Set it in .env.local (see .env.example) or in Vercel → Environment Variables for Production and Preview, then redeploy.'

/** Thrown when the environment is invalid. Names each variable and its rule, never a value. */
export class EnvError extends Error {
  readonly code = 'ENV_INVALID'
}

/**
 * Validates an environment against EnvSchema (blank values count as unset) and adds the *Configured flags. Throws
 * EnvError (ENV_INVALID) naming each bad variable and its rule, never its value.
 */
export function parseEnv(source: Readonly<Record<string, string | undefined>>) {
  const picked = Object.fromEntries(Object.keys(EnvSchema.shape).map(key => [key, source[key]]))
  const result = EnvSchema.safeParse(picked)
  if (!result.success) {
    const lines = result.error.issues.map(issue => `  ${String(issue.path[0])}: ${issue.message}`)
    throw new EnvError(['ENV_INVALID: these environment variables are invalid:', ...lines, FIX].join('\n'))
  }
  const e = result.data
  return {
    ...e,
    supabaseConfigured: Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    geminiConfigured: Boolean(e.GEMINI_API_KEY),
    cpcbConfigured: Boolean(e.DATA_GOV_IN_API_KEY),
    /** Recorded fixtures instead of Gemini, CPCB and Open-Meteo; never in production. */
    e2eStubs: e.E2E_STUBS === '1' && source.VERCEL_ENV !== 'production',
  }
}

export type Env = ReturnType<typeof parseEnv>
export const env: Env = parseEnv(process.env)
