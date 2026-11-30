// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { afterSettle, listen, softwareGl } from '../lib/ambient'

const gl = (renderer: string, debugInfo = true) =>
  ({
    RENDERER: 1,
    getExtension: () => (debugInfo ? { UNMASKED_RENDERER_WEBGL: 2 } : null),
    getParameter: () => renderer,
  }) as unknown as WebGLRenderingContext

describe('softwareGl', () => {
  it('spots software renderers, with or without the debug extension', () => {
    expect(softwareGl(gl('Google SwiftShader'))).toBe(true)
    expect(softwareGl(gl('llvmpipe (LLVM 15)', false))).toBe(true)
    expect(softwareGl(gl('ANGLE (NVIDIA GeForce RTX)'))).toBe(false)
  })
})

describe('afterSettle', () => {
  it('resolves 2.5 s after load, once for every caller', async () => {
    vi.useFakeTimers()
    const done = vi.fn()
    const first = afterSettle()
    expect(afterSettle()).toBe(first) // shared
    void first.then(done)
    await vi.advanceTimersByTimeAsync(2000)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(3000) // settle delay, then the idle callback (or its timeout)
    expect(done).toHaveBeenCalled()
    vi.useRealTimers()
  })
})

describe('listen', () => {
  it('adds the listener and returns its removal', () => {
    const target = new EventTarget()
    const handler = vi.fn()
    const off = listen(target, 'ping', handler)
    target.dispatchEvent(new Event('ping'))
    off()
    target.dispatchEvent(new Event('ping'))
    expect(handler).toHaveBeenCalledTimes(1)
  })
})
