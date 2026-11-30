'use client'

// Ambient motion (the skies, the welcome wash, the onboarding aurora) waits until the page has settled: each draws
// its first frame at once and starts looping only after the load event and a quiet moment. On a slow phone the
// first seconds go to the page the person came for, not to a background animation.

const SETTLE_MS = 2500
let settled: Promise<void> | undefined

/** Resolves once the page has loaded, then SETTLE_MS later when the main thread is idle (shared by every caller). */
export function afterSettle(): Promise<void> {
  settled ??= new Promise(resolve => {
    const idle = () =>
      'requestIdleCallback' in window ? requestIdleCallback(() => resolve(), { timeout: 2000 }) : resolve()
    const go = () => setTimeout(idle, SETTLE_MS)
    if (document.readyState === 'complete') go()
    else addEventListener('load', go, { once: true })
  })
  return settled
}

/**
 * True when WebGL runs in a software renderer (no GPU: SwiftShader, llvmpipe), where every frame of a full-screen
 * shader is CPU work on the main thread. Ambient skies then draw one still frame, as under reduced motion.
 */
export function softwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
  return /swiftshader|llvmpipe|softpipe|software/i.test(renderer)
}

/** addEventListener that returns its own removal, so an effect can collect every cleanup in one list. */
export function listen<E extends Event>(
  target: EventTarget,
  type: string,
  handler: (event: E) => void,
  options?: AddEventListenerOptions,
): () => void {
  const listener = handler as EventListener
  target.addEventListener(type, listener, options)
  return () => target.removeEventListener(type, listener)
}
