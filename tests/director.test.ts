import { describe, expect, it, vi } from 'vitest'
import { runAsDirectorLeader } from '../src/core/director'

describe('demo director leadership', () => {
  it('queues other tabs and promotes a waiting tab after the leader exits', async () => {
    let held = false
    const queue: Array<() => void> = []
    const lockManager = {
      request: vi.fn(async (_name: string, options: LockOptions, callback: (lock: Lock | null) => Promise<boolean>) => {
        expect(options.ifAvailable).toBeUndefined()
        if (held) await new Promise<void>(resolve => queue.push(resolve))
        held = true
        try { return await callback({} as Lock) }
        finally {
          held = false
          queue.shift()?.()
        }
      }),
    }
    vi.stubGlobal('navigator', { locks: lockManager })
    const firstController = new AbortController()
    const secondController = new AbortController()
    let releaseFirst: (() => void) | undefined
    const first = runAsDirectorLeader(firstController.signal, () => new Promise<void>(resolve => { releaseFirst = resolve }))
    await Promise.resolve()
    let secondStarted = false
    const second = runAsDirectorLeader(secondController.signal, async () => { secondStarted = true })
    await Promise.resolve()
    expect(secondStarted).toBe(false)
    releaseFirst?.()
    expect(await first).toBe(true)
    expect(await second).toBe(true)
    expect(secondStarted).toBe(true)
    vi.unstubAllGlobals()
  })
})
