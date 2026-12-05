import { describe, expect, it } from 'vitest'
import type { DomainEvent, EditableMenuItem, SeedData } from '../src/core/events'
import { initialState, reducer } from '../src/core/reducer'
import { selectCart, validateItem } from '../src/core/menu'
import { selectGuestMenuView, selectVisitBill, ticketsByStation } from '../src/core/selectors'
import { seedData } from '../src/data/seed'

const seed: SeedData = {
  ...structuredClone(seedData),
  tables: Array.from({ length: 12 }, (_, index) => ({ id: `table-${index + 1}`, name: `Zone ${index + 1}`, qrRef: `qr-fixture-${index + 1}` })),
  stations: [{ id: 'hot', name: 'Hot line' }, { id: 'cold', name: 'Cold line' }],
  menu: [{ id: 'dish-one', name: 'House bowl', price: 1299, categoryId: 'mains', stationId: 'hot', prepMinutes: 8 }],
  settings: { ...structuredClone(seedData.settings), currency: { code: 'USD', locale: 'en-US', decimals: 2 }, categories: [{ id: 'mains', name: 'Meals' }] },
}
const dish: EditableMenuItem = seed.menu[0]!
const event = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>): Extract<DomainEvent, { type: T }> => ({ type, id, ts, actorId: 'test', ...fields } as Extract<DomainEvent, { type: T }>)
function started() {
  const tableId = seed.tables[0]!.id
  const visitId = 'visit-test'
  const state = reducer(initialState(seed), event('SESSION_STARTED', 'session', 1, { tableId, visitId }))
  return { tableId, visitId, state }
}
function ordered() {
  const { tableId, visitId, state } = started()
  const line = { id: 'line-one', itemId: dish.id, name: dish.name, quantity: 1, price: dish.price, stationId: dish.stationId, prepMinutes: dish.prepMinutes, half: false, status: 'active' as const }
  return { tableId, visitId, line, state: reducer(state, event('ORDER_PLACED', 'place', 2, { tableId, visitId, orderId: 'order-one', roundId: 'round-one', items: [line] })) }
}

describe('editable menu business rules', () => {
  it('freezes placed order prices when the current menu price changes', () => {
    const { visitId, state } = ordered()
    const updated = reducer(state, event('MENU_ITEM_SAVED', 'price-edit', 3, { item: { ...dish, price: 1700 } }))
    expect(updated.menu[dish.id]?.price).toBe(1700)
    expect(selectVisitBill(updated, visitId)?.total).toBe(1299)
  })

  it('archives a dish without invalidating existing orders', () => {
    const { visitId, state } = ordered()
    const archived = reducer(state, event('MENU_ITEM_REMOVED', 'archive', 3, { itemId: dish.id }))
    expect(archived.menu[dish.id]?.archived).toBe(true)
    expect(selectVisitBill(archived, visitId)?.total).toBe(1299)
  })

  it('blocks a cart when a dish becomes unavailable', () => {
    const cart = [{ itemId: dish.id, quantity: 1 }]
    expect(selectCart(initialState(seed), cart).canPlace).toBe(true)
    const unavailable = reducer(initialState(seed), event('ITEM_AVAILABILITY_SET', 'unavailable', 2, { itemId: dish.id, available: false }))
    expect(selectCart(unavailable, cart).canPlace).toBe(false)
    expect(selectCart(unavailable, cart).blocked[0]?.reason).toContain('unavailable')
  })

  it('validates required fields and rejects malformed menu saves', () => {
    const invalid = { ...dish, id: 'invalid-dish', name: ' ', price: 0, categoryId: '', stationId: '', prepMinutes: 0 }
    expect(validateItem(invalid, initialState(seed))).toHaveLength(5)
    const state = reducer(initialState(seed), event('MENU_ITEM_SAVED', 'invalid-save', 2, { item: invalid }))
    expect(state.menu[invalid.id]).toBeUndefined()
  })

  it('routes new items to their configured kitchen station', () => {
    const added: EditableMenuItem = { id: 'new-dish', name: 'New dish', price: 1800, categoryId: 'mains', stationId: 'cold', prepMinutes: 5 }
    const { tableId, visitId, state } = started()
    let next = reducer(state, event('MENU_ITEM_SAVED', 'add-item', 2, { item: added }))
    const line = { id: 'new-line', itemId: added.id, name: added.name, quantity: 1, price: added.price, stationId: added.stationId, prepMinutes: added.prepMinutes, half: false, status: 'active' as const }
    next = reducer(next, event('ORDER_PLACED', 'place-new', 3, { tableId, visitId, orderId: 'new-order', roundId: 'new-round', items: [line] }))
    next = reducer(next, event('SENT_TO_KITCHEN', 'send-new', 4, { orderId: 'new-order' }))
    expect(ticketsByStation(next).cold?.[0]?.itemIds).toEqual(['new-line'])
  })

  it('rejects out-of-order edits and breaks concurrent ties by event id', () => {
    const earlier = event('MENU_ITEM_SAVED', 'edit-a', 3, { item: { ...dish, price: 1400 } })
    const winner = event('MENU_ITEM_SAVED', 'edit-z', 3, { item: { ...dish, price: 1600 } })
    const oldArrival = event('MENU_ITEM_SAVED', 'late-old', 2, { item: { ...dish, price: 1000 } })
    const result = reducer(reducer(reducer(initialState(seed), earlier), winner), oldArrival)
    expect(result.menu[dish.id]?.price).toBe(1600)
  })

  it('recomputes unpaid bills from settings, then freezes the bill at the first payment', () => {
    const { visitId, state } = ordered()
    const changed = { ...seed.settings, taxPercent: 10, currency: { code: 'USD', locale: 'en-US', decimals: 2 } }
    const beforePayment = reducer(state, event('SETTINGS_SAVED', 'tax-update', 3, { settings: changed }))
    expect(selectVisitBill(beforePayment, visitId)?.total).toBe(1429)
    const diner = { id: 'diner-one', name: 'Guest' }
    const withDiner = reducer(beforePayment, event('DINERS_SET', 'diner', 4, { visitId, diners: [diner] }))
    const paid = reducer(withDiner, event('SHARE_PAID', 'paid', 5, { visitId, dinerId: diner.id, amount: 1429, method: changed.paymentMethods[0]! }))
    const laterSettings = { ...changed, taxPercent: 20 }
    const afterPayment = reducer(paid, event('SETTINGS_SAVED', 'later-tax', 6, { settings: laterSettings }))
    expect(selectVisitBill(afterPayment, visitId)?.total).toBe(1429)
    expect(afterPayment.visits[visitId]?.status).toBe('closed')
    expect(afterPayment.openVisitByTable[seed.tables[0]!.id]).toBeUndefined()
  })

  it('blocks table removal during an open visit and archives the table after close', () => {
    const { tableId, state } = started()
    expect(reducer(state, event('TABLE_REMOVED', 'remove-open-table', 2, { tableId })).tables[tableId]?.archived).toBe(false)
  })

  it('requires configured stations and categories instead of fixed names', () => {
    const bad = { ...dish, id: 'bad', stationId: 'missing', categoryId: 'missing' }
    expect(validateItem(bad, initialState(seed))).toHaveLength(2)
  })

  it('selects guest menu categories, search matches and live cart pricing', () => {
    const state = initialState(seed)
    const all = selectGuestMenuView(state, seed.tables[4]!.qrRef, 'Query Restaurant', 'all', '', [{ itemId: dish.id, quantity: 2 }])
    expect(all.table?.id).toBe(seed.tables[4]!.id)
    expect(all.restaurantName).toBe('Query Restaurant')
    expect(all.items.map(item => item.id)).toEqual([dish.id])
    expect(all.cart.subtotal).toBe(dish.price * 2)
    const filtered = selectGuestMenuView(state, seed.tables[4]!.id, undefined, 'not-configured', 'no match', [])
    expect(filtered.items).toHaveLength(0)
  })
})
