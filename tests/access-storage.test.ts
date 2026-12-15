import { describe, expect, it } from 'vitest'
import { authenticate, canAccessPath, can, isLastActiveAdmin } from '../src/core/access'
import { initialState } from '../src/core/reducer'
import { createEventStore, EVENT_KEY_PREFIX } from '../src/core/storage'
import { seedData } from '../src/data/seed'
import type { DomainEvent } from '../src/core/events'

class MemoryStorage implements Storage {
  private values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

describe('roles and demo authentication', () => {
  it('authenticates only active staff accounts and keeps route checks role based', () => {
    const state = initialState(seedData)
    expect(authenticate(state, ' ADMIN ', 'admin-demo')?.role).toBe('Admin')
    expect(authenticate(state, 'admin@dineorbit.demo', 'admin-demo')).toBeUndefined()
    expect(can('Cook', 'ticket-done')).toBe(true)
    expect(can('Cook', 'settings-edit')).toBe(false)
    expect(canAccessPath('Guest', '/t/generated-table')).toBe(true)
    expect(canAccessPath('Waiter', '/manager/settings')).toBe(false)
    const admin = Object.values(state.staff).find(account => account.role === 'Admin')!
    expect(isLastActiveAdmin(state, admin.id)).toBe(true)
  })
})

describe('event storage', () => {
  it('persists each event under its own key and hydrates in deterministic order', () => {
    const storage = new MemoryStorage()
    const store = createEventStore(storage)
    const a: DomainEvent = { id: 'a', ts: 5, actorId: 'actor', type: 'RESET' }
    const b: DomainEvent = { id: 'b', ts: 5, actorId: 'actor', type: 'RESET' }
    store.append(b)
    store.append(a)
    expect(storage.length).toBe(2)
    expect(storage.key(0)).toContain(EVENT_KEY_PREFIX)
    expect(store.read().map(event => event.id)).toEqual(['a', 'b'])
  })

  it('keeps accepting events in memory when browser storage throws', () => {
    const broken: Storage = { get length(): number { throw new Error('quota') }, clear() { throw new Error('quota') }, getItem() { throw new Error('quota') }, key() { throw new Error('quota') }, removeItem() { throw new Error('quota') }, setItem() { throw new Error('quota') } }
    const store = createEventStore(broken)
    const event: DomainEvent = { id: 'still-works', ts: 1, actorId: 'actor', type: 'RESET' }
    store.append(event)
    expect(store.isMemoryOnly()).toBe(true)
    expect(store.read().map(item => item.id)).toEqual(['still-works'])
  })

  it('hydrates persisted keys once instead of rescanning all keys per append', () => {
    let lengthReads = 0
    const storage = new MemoryStorage()
    const counted: Storage = {
      get length() { lengthReads += 1; return storage.length },
      clear: () => storage.clear(), getItem: key => storage.getItem(key), key: index => storage.key(index),
      removeItem: key => storage.removeItem(key), setItem: (key, value) => storage.setItem(key, value),
    }
    const store = createEventStore(counted)
    for (let index = 0; index < 30; index += 1) store.append({ id: `event-${index}`, ts: index, actorId: 'test', type: 'RESET' })
    expect(lengthReads).toBe(1)
    expect(store.read()).toHaveLength(30)
  })

  it('clears persisted demo activity after 24 hours', () => {
    const storage = new MemoryStorage()
    storage.setItem(`${EVENT_KEY_PREFIX}old`, JSON.stringify({ id: 'old', ts: Date.now() - 24 * 60 * 60 * 1000 - 1, actorId: 'guest', type: 'RESET' }))
    const store = createEventStore(storage)
    expect(store.read().map(event => event.type)).toEqual(['RESET'])
    expect(storage.length).toBe(0)
  })

  it('does not sort and return the whole event log for every append', () => {
    const store = createEventStore(new MemoryStorage())
    const first: DomainEvent = { id: 'first', ts: 1, actorId: 'test', type: 'RESET' }
    const second: DomainEvent = { id: 'second', ts: 2, actorId: 'test', type: 'RESET' }
    expect(store.append(first)).toBeUndefined()
    expect(store.append(second)).toBeUndefined()
    expect(store.read().map(event => event.id)).toEqual(['first', 'second'])
  })

  it('keeps ambient events memory-only so a newly opened tab does not hydrate them', () => {
    const storage = new MemoryStorage()
    const activeTab = createEventStore(storage)
    const ambient: DomainEvent = { id: 'ambient-only', ts: 1, actorId: 'simulator', type: 'SESSION_STARTED', tableId: 'table-demo', visitId: 'ambient-visit' }
    activeTab.append(ambient, { persist: false })
    expect(activeTab.read()).toEqual([ambient])
    expect(createEventStore(storage).read()).toEqual([])
  })
})
