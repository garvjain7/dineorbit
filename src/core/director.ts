export async function runAsDirectorLeader(signal: AbortSignal, run: (signal: AbortSignal) => Promise<void>): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.locks) return false
  return navigator.locks.request('dineorbit:director:v1', { ifAvailable: true, signal }, async lock => {
    if (!lock) return false
    await run(signal)
    return true
  })
}

export function startDirectorLoop(tick: () => void, signal: AbortSignal, intervalMs = 1000): void {
  let handle: ReturnType<typeof setTimeout> | undefined
  const run = () => {
    if (signal.aborted) return
    tick()
    handle = globalThis.setTimeout(run, intervalMs)
  }
  signal.addEventListener('abort', () => { if (handle !== undefined) globalThis.clearTimeout(handle) }, { once: true })
  run()
}
