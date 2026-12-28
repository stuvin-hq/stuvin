/**
 * Global polyfills for STUVIN Mobile React Native (Hermes / JavaScriptCore runtime).
 *
 * Hermes on React Native implements AbortController and AbortSignal, but lacks
 * modern static methods such as AbortSignal.timeout().
 */

interface AbortSignalStatic {
  timeout?: (ms: number) => AbortSignal
}

const g = (
  typeof globalThis !== 'undefined'
    ? globalThis
    : typeof global !== 'undefined'
    ? global
    : typeof window !== 'undefined'
    ? window
    : {}
) as Record<string, unknown>

const ResolvedAbortSignal = (
  g.AbortSignal ??
  (typeof AbortController !== 'undefined'
    ? new AbortController().signal?.constructor
    : undefined)
) as AbortSignalStatic | undefined

if (ResolvedAbortSignal && typeof ResolvedAbortSignal.timeout !== 'function') {
  ResolvedAbortSignal.timeout = function timeout(ms: number): AbortSignal {
    const controller = new AbortController()
    const timer = setTimeout(() => {
      const error = new Error('The operation was aborted due to timeout')
      error.name = 'TimeoutError'
      controller.abort(error)
    }, ms) as unknown as { unref?: () => void }
    if (typeof timer?.unref === 'function') {
      timer.unref()
    }
    return controller.signal
  }
}

if (!g.AbortSignal && ResolvedAbortSignal) {
  g.AbortSignal = ResolvedAbortSignal
}

export {}
