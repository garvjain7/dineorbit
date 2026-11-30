export type Clock = { now: () => number }
export const systemClock: Clock = { now: () => Date.now() }
export function elapsedMs(startedAt: number, clock: Clock = systemClock): number { return Math.max(0, clock.now() - startedAt) }
export function createTicker(clock: Clock, intervalMs = 1000): { subscribe: (listener: (now: number) => void) => () => void; stop: () => void } {
  const listeners = new Set<(now: number) => void>()
  const timer = globalThis.setInterval(() => { const now = clock.now(); listeners.forEach(listener => listener(now)) }, intervalMs)
  return { subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) }, stop() { globalThis.clearInterval(timer); listeners.clear() } }
}
