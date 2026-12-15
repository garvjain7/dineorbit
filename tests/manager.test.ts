import { describe, expect, it } from 'vitest'
import type { DomainEvent, OrderLineSnapshot } from '../src/core/events'
import { initialState, reducer } from '../src/core/reducer'
import { selectManagerDashboard, selectManagerTables, selectTableByNumber, selectTableNumber, selectVisitBill } from '../src/core/selectors'
import { createDineOrbitStore } from '../src/core/store'
import { createEventStore } from '../src/core/storage'
import { seedData } from '../src/data/seed'

class MemoryStorage implements Storage {
  private values = new Map<string, string>()
  get length() { return this.values.size }
  clear() { this.values.clear() }
  getItem(key: string) { return this.values.get(key) ?? null }
  key(index: number) { return [...this.values.keys()][index] ?? null }
  removeItem(key: string) { this.values.delete(key) }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

const managerId = seedData.staff.find(staff => staff.role === 'Manager')!.id
const firstTable = seedData.tables[0]!
const firstDish = seedData.menu[0]!
const baseEvent = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>, actorId = 'fixture') => ({ type, id, ts, actorId, ...fields } as Extract<DomainEvent, { type: T }>)

function orderLine(id: string, itemId = firstDish.id): OrderLineSnapshot {
  const item = seedData.menu.find(dish => dish.id === itemId)!
  return { id, itemId, name: item.name, quantity: 2, price: item.price, stationId: item.stationId, prepMinutes: item.prepMinutes, half: false, status: 'active' }
}

function stateWithTicket(now: number, startedAgoMs: number) {
  const visitId = 'visit:manager-dashboard'
  const tableId = firstTable.id
  let state = initialState(seedData)
  const startedAt = now - startedAgoMs
  state = reducer(state, baseEvent('SESSION_STARTED', 'manager-session', startedAt - 2_000, { tableId, visitId }, `guest:${tableId}`))
  state = reducer(state, baseEvent('ORDER_PLACED', 'manager-order', startedAt - 1_000, { tableId, visitId, orderId: 'order:manager', roundId: 'round:manager', items: [orderLine('line:manager')] }, `guest:${tableId}`))
  state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'manager-send', startedAt, { orderId: 'order:manager' }, managerId))
  return state
}

describe('Manager dashboard selectors', () => {
  it('computes sales, orders, top dishes, prep time and rating from event-derived state', () => {
    const dayStart = new Date(2026, 4, 12).getTime()
    const now = dayStart + 12 * 60 * 60_000
    const visitId = 'visit:manager-metrics'
    const tableId = firstTable.id
    let state = initialState(seedData)
    state = reducer(state, baseEvent('SESSION_STARTED', 'metrics-session', dayStart + 1_000, { tableId, visitId }, `guest:${tableId}`))
    state = reducer(state, baseEvent('ORDER_PLACED', 'metrics-order', dayStart + 2_000, { tableId, visitId, orderId: 'order:metrics', roundId: 'round:metrics', items: [orderLine('line:metrics')] }, `guest:${tableId}`))
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'metrics-send', dayStart + 3_000, { orderId: 'order:metrics' }, managerId))
    state = reducer(state, baseEvent('TICKET_DONE', 'metrics-done', dayStart + 123_000, { ticketId: `auto:sent:order:metrics:${firstDish.stationId}` }, managerId))
    const diner = { id: 'diner:metrics', name: 'Guest' }
    state = reducer(state, baseEvent('DINERS_SET', 'metrics-diners', dayStart + 124_000, { visitId, diners: [diner] }, `guest:${tableId}`))
    const total = selectVisitBill(state, visitId)!.total
    state = reducer(state, baseEvent('SHARE_PAID', 'metrics-paid', dayStart + 125_000, { visitId, dinerId: diner.id, amount: total, method: seedData.settings.paymentMethods[0]! }, `guest:${tableId}`))
    state = reducer(state, baseEvent('RATED', 'metrics-rated', dayStart + 126_000, { visitId, stars: 5 }, `guest:${tableId}`))

    const dashboard = selectManagerDashboard(state, managerId, now)
    expect(dashboard.todaySales).toBe(total)
    expect(dashboard.todayOrderCount).toBe(1)
    expect(dashboard.topDishes).toEqual([{ id: firstDish.id, name: firstDish.name, quantity: 2 }])
    expect(dashboard.averagePrepMinutes).toBeCloseTo(2 * seedData.settings.demo.speed)
    expect(dashboard.averageRating).toBe(5)
    expect(dashboard.ratingCount).toBe(1)
  })

  it('classifies unfinished tickets using the configured warning and late thresholds', () => {
    const now = new Date(2026, 4, 12, 12).getTime()
    const state = stateWithTicket(now, 9 * 60_000)
    const dashboard = selectManagerDashboard(state, managerId, now)
    expect(dashboard.lateTickets).toBe(1)
    expect(dashboard.warningTickets).toBe(0)
  })

  it('uses the optional table number first and preserves position fallback for unnumbered tables', () => {
    let state = initialState(seedData)
    const updated = { ...state.tables[firstTable.id]!, tableNumber: 18 }
    state = reducer(state, baseEvent('TABLE_SAVED', 'number-first-table', 1, { table: updated }, managerId))
    expect(selectTableByNumber(state, 18)?.id).toBe(firstTable.id)
    expect(selectTableNumber(state, firstTable.id)).toBe(18)
    expect(selectTableByNumber(state, 2)?.id).toBe(seedData.tables[1]!.id)
    expect(selectTableByNumber(state, 1)).toBeUndefined()
    expect(selectManagerTables(state)[0]?.id).toBe(seedData.tables[1]!.id)
  })
})

describe('Manager actions', () => {
  it('edits menu details through MENU_ITEM_SAVED while leaving placed order snapshots unchanged', () => {
    const eventStore = createEventStore(new MemoryStorage())
    const store = createDineOrbitStore(seedData, eventStore)
    const tableId = firstTable.id
    const visitId = store.getState().startSession(tableId)!
    const placed = store.getState().placeOrder([{ itemId: firstDish.id, quantity: 1 }], tableId, visitId)
    expect(placed.ok).toBe(true)
    if (!placed.ok) return
    const changed = { ...firstDish, name: `${firstDish.name} Special`, description: 'Updated description', allergens: ['Dairy'], spice: 'Mild' as const, halfPrice: Math.floor(firstDish.price / 2), categoryId: seedData.categories[1]!.id }
    expect(store.getState().editDish(changed, managerId).ok).toBe(true)
    expect(store.getState().domain.menu[firstDish.id]).toMatchObject(changed)
    expect(store.getState().domain.orders[placed.value]?.items[0]).toMatchObject({ name: firstDish.name, price: firstDish.price })
    expect(eventStore.read().at(-1)).toMatchObject({ type: 'MENU_ITEM_SAVED', item: changed })
    expect(store.getState().archiveDish(firstDish.id, managerId).ok).toBe(true)
    expect(store.getState().domain.menu[firstDish.id]?.archived).toBe(true)
    expect(store.getState().domain.orders[placed.value]?.items[0]).toMatchObject({ name: firstDish.name, price: firstDish.price })
  })

  it('adds, renames, numbers and archives tables with event-backed manager actions', () => {
    const eventStore = createEventStore(new MemoryStorage())
    const store = createDineOrbitStore(seedData, eventStore)
    const id = 'table:manager-new'
    expect(store.getState().saveTable({ id, name: 'Garden', tableNumber: 18 }, managerId).ok).toBe(true)
    expect(store.getState().domain.tables[id]).toMatchObject({ name: 'Garden', tableNumber: 18, qrRef: expect.any(String) })
    expect(store.getState().saveTable({ id: 'table:duplicate-number', name: 'Second Garden', tableNumber: 18 }, managerId)).toMatchObject({ ok: false })
    expect(store.getState().saveTable({ id: 'table:legacy-conflict', name: 'Legacy conflict', tableNumber: 2 }, managerId)).toMatchObject({ ok: false })
    expect(store.getState().saveTable({ id: 'table:invalid-number', name: 'Invalid', tableNumber: 0 }, managerId)).toMatchObject({ ok: false })
    expect(store.getState().saveTable({ id, name: 'Garden East', tableNumber: 19 }, managerId).ok).toBe(true)
    expect(store.getState().removeTable(id, managerId).ok).toBe(true)
    expect(store.getState().domain.tables[id]?.archived).toBe(true)
    expect(eventStore.read().filter(event => event.type === 'TABLE_SAVED')).toHaveLength(2)
    expect(eventStore.read().find(event => event.type === 'TABLE_REMOVED')).toMatchObject({ type: 'TABLE_REMOVED', tableId: id })
  })

  it('prevents archiving a table with an open visit', () => {
    const store = createDineOrbitStore(seedData, createEventStore(new MemoryStorage()))
    const tableId = firstTable.id
    store.getState().eventStore.append(baseEvent('SESSION_STARTED', 'occupied-table', 1, { tableId, visitId: 'visit:occupied' }, `guest:${tableId}`))
    expect(store.getState().removeTable(tableId, managerId)).toMatchObject({ ok: false })
    expect(store.getState().domain.tables[tableId]?.archived).toBe(false)
  })
})
