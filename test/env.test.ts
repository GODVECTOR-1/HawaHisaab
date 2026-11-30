import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EnvError, EnvSchema, parseEnv } from '../lib/env'

describe('env', () => {
  it('has exactly the keys in .env.example', () => {
    const example = readFileSync('.env.example', 'utf8').match(/^[A-Z0-9_]+(?==)/gm) ?? []
    expect(Object.keys(EnvSchema.shape).sort()).toEqual([...example].sort())
  })

  it('runs with nothing set: secrets off, non-secrets defaulted', () => {
    const env = parseEnv({ GEMINI_API_KEY: '', GEMINI_DAILY_CAP: '' })
    expect(env).toMatchObject({
      GEMINI_MODEL: 'gemini-3.5-flash-lite',
      GEMINI_DAILY_CAP: 15,
      CPCB_RESOURCE_ID: '3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69',
    })
    expect(env).toMatchObject({
      supabaseConfigured: false,
      geminiConfigured: false,
      cpcbConfigured: false,
      e2eStubs: false,
    })
  })

  it('reports configured services', () => {
    const env = parseEnv({
      NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'x'.repeat(40),
      GEMINI_API_KEY: 'g'.repeat(39),
      GEMINI_DAILY_CAP: '0',
    })
    expect(env).toMatchObject({
      supabaseConfigured: true,
      geminiConfigured: true,
      cpcbConfigured: false,
      GEMINI_DAILY_CAP: 0,
    })
  })

  it('throws ENV_INVALID naming each bad variable and its rule, never the value', () => {
    let error: unknown
    try {
      parseEnv({
        GEMINI_MODEL: 'gemini-flash-latest',
        GEMINI_DAILY_CAP: 'lots',
        NEXT_PUBLIC_SUPABASE_URL: 'secret-ish-value',
      })
    } catch (e) {
      error = e
    }
    expect(error).toBeInstanceOf(EnvError)
    const message = (error as EnvError).message
    expect((error as EnvError).code).toBe('ENV_INVALID')
    expect(message).toContain('GEMINI_MODEL: must be a pinned stable model id')
    expect(message).toContain('GEMINI_DAILY_CAP: must be a whole number')
    expect(message).toContain('NEXT_PUBLIC_SUPABASE_URL: must be the project URL')
    expect(message).toContain('Vercel → Environment Variables for Production and Preview')
    for (const value of ['gemini-flash-latest', 'lots', 'secret-ish-value']) expect(message).not.toContain(value)
  })

  it('never uses E2E stubs in production', () => {
    expect(parseEnv({ E2E_STUBS: '1' }).e2eStubs).toBe(true)
    expect(parseEnv({ E2E_STUBS: '1', VERCEL_ENV: 'production' }).e2eStubs).toBe(false)
  })
})
