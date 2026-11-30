import { ApiError } from '@google/genai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GeminiTask } from '../../lib/server/gemini'

// A fake Gemini behind the real runGemini: the SDK class is replaced, the time budget runs on fake timers.
const env = vi.hoisted(() => ({
  GEMINI_API_KEY: 'test-key' as string | undefined,
  GEMINI_MODEL: 'gemini-3.8-flash',
  GEMINI_DAILY_CAP: 1000,
}))
vi.mock('../../lib/env', () => ({ env }))
const generateContent = vi.hoisted(() => vi.fn())
vi.mock('@google/genai', async importOriginal => ({
  ...(await importOriginal<typeof import('@google/genai')>()),
  GoogleGenAI: class {
    models = { generateContent }
  },
}))

const ok = (body: unknown, finishReason = 'STOP') => ({ text: JSON.stringify(body), candidates: [{ finishReason }] })
const apiError = (status: number, message = 'error') => new ApiError({ status, message })
const task: GeminiTask<{ answer: string }> = {
  system: 'system',
  prompt: '{"q":1}',
  schema: {},
  temperature: 0.4,
  validate: raw =>
    raw && typeof raw === 'object' && 'answer' in raw && raw.answer === 'yes'
      ? { ok: true, value: { answer: 'yes' } }
      : { ok: false, errors: ['answer must be yes'] },
}
async function load() {
  vi.resetModules() // fresh per-instance state: daily count, per-IP gate, auth failures
  return import('../../lib/server/gemini')
}

beforeEach(() => {
  Object.assign(env, { GEMINI_API_KEY: 'test-key', GEMINI_DAILY_CAP: 1000 })
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
  vi.setSystemTime(new Date('2026-11-29T12:00:00+05:30'))
})
afterEach(() => {
  vi.useRealTimers()
  generateContent.mockReset()
})

describe('runGemini', () => {
  it('valid output → ok, with the pinned model', async () => {
    const { runGemini } = await load()
    generateContent.mockResolvedValue(ok({ answer: 'yes' }))
    expect(await runGemini(task, '203.0.113.1')).toEqual({
      ok: true,
      value: { answer: 'yes' },
      model: 'gemini-3.8-flash',
    })
    const config = generateContent.mock.calls[0]?.[0]?.config
    expect(config).toMatchObject({
      systemInstruction: 'system',
      responseMimeType: 'application/json',
      temperature: 0.4,
      thinkingConfig: { thinkingLevel: 'LOW' },
    })
  })

  it('asks for the lowest thinking level the model takes: MINIMAL, or LOW on gemini-3.8-flash (rejects MINIMAL)', async () => {
    const { runGemini } = await load()
    generateContent.mockResolvedValue(ok({ answer: 'yes' }))
    env.GEMINI_MODEL = 'gemini-3.6-flash'
    try {
      await runGemini(task, '203.0.113.2')
    } finally {
      env.GEMINI_MODEL = 'gemini-3.8-flash'
    }
    expect(generateContent.mock.calls[0]?.[0]?.config?.thinkingConfig).toEqual({ thinkingLevel: 'MINIMAL' })
  })

  it('invalid output → one retry with the errors appended → ok', async () => {
    const { runGemini } = await load()
    generateContent.mockResolvedValueOnce(ok({ answer: 'no' })).mockResolvedValueOnce(ok({ answer: 'yes' }))
    expect((await runGemini(task, undefined)).ok).toBe(true)
    expect(generateContent).toHaveBeenCalledTimes(2)
    expect(generateContent.mock.calls[1]?.[0]?.contents).toContain('answer must be yes')
  })

  it('invalid twice (or not JSON) → invalid_output', async () => {
    const { runGemini } = await load()
    generateContent
      .mockResolvedValueOnce(ok({ answer: 'no' }))
      .mockResolvedValueOnce({ text: 'not json', candidates: [{ finishReason: 'STOP' }] })
    expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'invalid_output' })
  })

  it('no retry when less than 3 s of the 12 s budget remain', async () => {
    const { runGemini } = await load()
    generateContent.mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve(ok({ answer: 'no' })), 9500)),
    )
    const out = runGemini(task, undefined)
    await vi.advanceTimersByTimeAsync(9500)
    expect(await out).toEqual({ ok: false, reason: 'invalid_output' })
    expect(generateContent).toHaveBeenCalledTimes(1)
  })

  it('a hang → timeout at 12 s, and the request is aborted', async () => {
    const { runGemini } = await load()
    generateContent.mockReturnValue(new Promise(() => {}))
    const out = runGemini(task, undefined)
    await vi.advanceTimersByTimeAsync(12000)
    expect(await out).toEqual({ ok: false, reason: 'timeout' })
    expect((generateContent.mock.calls[0]?.[0]?.config?.abortSignal as AbortSignal).aborted).toBe(true)
  })

  it.each([
    [429, 'upstream_busy', 1],
    [500, 'upstream', 2],
    [503, 'upstream', 2],
    [400, 'upstream', 2],
  ] as const)('Gemini %i → %s (%i calls)', async (status, reason, calls) => {
    const { runGemini } = await load()
    generateContent.mockRejectedValue(apiError(status))
    expect(await runGemini(task, undefined)).toEqual({ ok: false, reason, status })
    expect(generateContent).toHaveBeenCalledTimes(calls)
  })

  it.each([401, 403, 400])(
    'auth/permission error %i → unavailable; aiAvailable false for 10 min without calling again',
    async status => {
      const { runGemini, aiAvailable } = await load()
      generateContent.mockRejectedValue(
        apiError(status, status === 400 ? 'API key not valid. API_KEY_INVALID' : 'denied'),
      )
      expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'unavailable', status })
      expect(aiAvailable()).toBe(false)
      expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'unavailable' }) // gated: no call, no status
      expect(generateContent).toHaveBeenCalledTimes(1)
      vi.advanceTimersByTime(600_000)
      expect(aiAvailable()).toBe(true)
    },
  )

  it.each(['SAFETY', 'RECITATION'])('finish reason %s → safety, no retry', async finishReason => {
    const { runGemini } = await load()
    generateContent.mockResolvedValue(ok({ answer: 'yes' }, finishReason))
    expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'safety' })
    expect(generateContent).toHaveBeenCalledTimes(1)
  })

  it('a network error → upstream', async () => {
    const { runGemini } = await load()
    generateContent.mockRejectedValue(new TypeError('fetch failed'))
    expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'upstream' })
  })

  it('no key → unavailable; GEMINI_DAILY_CAP=0 → cap; neither calls Gemini', async () => {
    env.GEMINI_API_KEY = undefined
    expect(await (await load()).runGemini(task, undefined)).toEqual({ ok: false, reason: 'unavailable' })
    Object.assign(env, { GEMINI_API_KEY: 'test-key', GEMINI_DAILY_CAP: 0 })
    const { runGemini, aiAvailable } = await load()
    expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'cap' })
    expect(aiAvailable()).toBe(false)
    expect(generateContent).not.toHaveBeenCalled()
  })

  it('the daily cap counts calls per instance and resets on the next IST day', async () => {
    env.GEMINI_DAILY_CAP = 2
    const { runGemini, aiAvailable } = await load()
    generateContent.mockResolvedValue(ok({ answer: 'yes' }))
    await runGemini(task, undefined)
    await runGemini(task, undefined)
    expect(await runGemini(task, undefined)).toEqual({ ok: false, reason: 'cap' })
    expect(aiAvailable()).toBe(false)
    vi.setSystemTime(new Date('2026-11-30T00:05:00+05:30'))
    expect((await runGemini(task, undefined)).ok).toBe(true)
  })

  it('the per-IP gate allows 120 requests per hour → limit; another IP is unaffected', async () => {
    const { runGemini } = await load()
    generateContent.mockResolvedValue(ok({ answer: 'yes' }))
    for (let i = 0; i < 120; i++) await runGemini(task, '198.51.100.9')
    expect(await runGemini(task, '198.51.100.9')).toEqual({ ok: false, reason: 'limit' })
    expect((await runGemini(task, '198.51.100.10')).ok).toBe(true)
  })
})
