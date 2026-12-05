export type Clock = { now: () => number }
export const systemClock: Clock = { now: () => Date.now() }
export function elapsedMs(startedAt: number, clock: Clock = systemClock): number { return Math.max(0, clock.now() - startedAt) }

const clockListeners = new Set<(now: number) => void>()
let sharedHandle: ReturnType<typeof setInterval> | undefined

/** One document-wide ticker shared by reactive views and the demo director. */
export function subscribeToClock(listener: (now: number) => void): () => void {
  clockListeners.add(listener)
  if (sharedHandle === undefined) {
    sharedHandle = globalThis.setInterval(() => {
      const now = systemClock.now()
      clockListeners.forEach(subscriber => subscriber(now))
    }, 1000)
  }
  return () => {
    clockListeners.delete(listener)
    if (clockListeners.size === 0 && sharedHandle !== undefined) {
      globalThis.clearInterval(sharedHandle)
      sharedHandle = undefined
    }
  }
}

export function createTicker(clock: Clock, intervalMs = 1000): { subscribe: (listener: (now: number) => void) => () => void; stop: () => void } {
  const listeners = new Set<(now: number) => void>()
  const timer = globalThis.setInterval(() => { const now = clock.now(); listeners.forEach(listener => listener(now)) }, intervalMs)
  return { subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) }, stop() { globalThis.clearInterval(timer); listeners.clear() } }
}
