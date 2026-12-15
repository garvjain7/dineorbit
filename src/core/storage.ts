import type { DomainEvent } from './events'

export const EVENT_KEY_PREFIX = 'dineorbit:event:v2:'
export const DEMO_DATA_TTL_MS = 24 * 60 * 60 * 1000
export type AppendOptions = { persist?: boolean }
export interface EventStore {
  read(): DomainEvent[]
  append(event: DomainEvent, options?: AppendOptions): void
  clear(): void
  subscribe(listener: (event: DomainEvent) => void): () => void
  isMemoryOnly(): boolean
}

export function sortEvents(events: DomainEvent[]): DomainEvent[] {
  return [...events].sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))
}

export function createEventStore(storage?: Storage, channel?: BroadcastChannel): EventStore {
  let targetStorage = storage
  let memoryOnly = false
  if (!targetStorage) {
    try { targetStorage = globalThis.localStorage } catch { memoryOnly = true }
  }
  const targetChannel = channel ?? (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dineorbit:events:v2') : undefined)
  const memory = new Map<string, DomainEvent>()
  let hydrated = false
  const listeners = new Set<(event: DomainEvent) => void>()
  const notify = (event: DomainEvent) => listeners.forEach(listener => listener(event))
  const hydrate = (): void => {
    if (hydrated) return
    hydrated = true
    if (!memoryOnly) {
      try {
        for (let index = 0; index < (targetStorage?.length ?? 0); index += 1) {
          const key = targetStorage?.key(index)
          if (!key?.startsWith(EVENT_KEY_PREFIX)) continue
          try {
            const event = JSON.parse(targetStorage?.getItem(key) ?? 'null') as DomainEvent | null
            if (event?.id) memory.set(event.id, event)
          } catch { /* Ignore one malformed event and keep hydrating. */ }
        }
        const latestEventAt = Math.max(0, ...[...memory.values()].map(event => event.ts))
        if (latestEventAt > 0 && Date.now() - latestEventAt >= DEMO_DATA_TTL_MS) {
          clearStorage()
          const reset: DomainEvent = { id: `reset:expired:${Date.now()}`, ts: Date.now(), actorId: 'system', type: 'RESET' }
          memory.set(reset.id, reset)
          targetChannel?.postMessage({ event: reset, persist: false })
          notify(reset)
        }
      } catch { memoryOnly = true }
    }
  }
  const scan = (): DomainEvent[] => { hydrate(); return sortEvents([...memory.values()]) }
  const persist = (event: DomainEvent): void => {
    memory.set(event.id, event)
    if (memoryOnly) return
    try { targetStorage?.setItem(`${EVENT_KEY_PREFIX}${encodeURIComponent(event.id)}`, JSON.stringify(event)) }
    catch { memoryOnly = true }
  }
  const clearStorage = (): void => {
    memory.clear()
    try {
      const keys: string[] = []
      for (let index = 0; index < (targetStorage?.length ?? 0); index += 1) {
        const key = targetStorage?.key(index)
        if (key?.startsWith(EVENT_KEY_PREFIX)) keys.push(key)
      }
      keys.forEach(key => targetStorage?.removeItem(key))
    } catch { memoryOnly = true }
  }
  if (targetChannel) targetChannel.onmessage = (message: MessageEvent<{ event: DomainEvent; persist: boolean } | DomainEvent>) => {
    const payload = message.data
    const event = 'event' in payload ? payload.event : payload
    const shouldPersist = 'event' in payload ? payload.persist : event.type !== 'RESET'
    if (event.type === 'RESET') clearStorage()
    else if (shouldPersist) persist(event)
    else memory.set(event.id, event)
    notify(event)
  }
  if (typeof window !== 'undefined') window.addEventListener('storage', event => {
    if (!event.key?.startsWith(EVENT_KEY_PREFIX) || !event.newValue) return
    try {
      const item = JSON.parse(event.newValue) as DomainEvent
      hydrate()
      if (!memory.has(item.id)) { memory.set(item.id, item); notify(item) }
    } catch { /* Malformed external writes do not block the app. */ }
  })
  return {
    read: scan,
    append(event, options = {}) {
      hydrate()
      if (memory.has(event.id)) return
      if (options.persist !== false) persist(event)
      else memory.set(event.id, event)
      targetChannel?.postMessage({ event, persist: options.persist !== false })
      notify(event)
    },
    clear() {
      clearStorage()
      hydrated = true
      const reset: DomainEvent = { id: `reset:${Date.now()}`, ts: Date.now(), actorId: 'system', type: 'RESET' }
      targetChannel?.postMessage({ event: reset, persist: false })
      notify(reset)
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    isMemoryOnly: () => memoryOnly,
  }
}
