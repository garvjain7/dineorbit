import { describe, expect, it } from 'vitest'
import type { DomainEvent, OrderLineSnapshot, SeedData } from '../src/core/events'
import { initialState, reducer, replay } from '../src/core/reducer'
import { selectTablePhase, selectTableState, ticketsByStation } from '../src/core/selectors'
import { calculateBill, splitAmount, subtotal, tipAmount } from '../src/core/money'
import { seedData } from '../src/data/seed'

const fixture: SeedData = {
  ...structuredClone(seedData),
  tables: Array.from({ length: 12 }, (_, index) => ({ id: `fixture-table-${index + 1}`, name: `Room ${index + 1}` })),
  stations: [{ id: 'hot', name: 'Hot line' }, { id: 'cold', name: 'Cold line' }],
  menu: [
    { id: 'soup', name: 'Soup', categoryId: 'mains', stationId: 'hot', price: 1299, prepMinutes: 8 },
    { id: 'juice', name: 'Juice', categoryId: 'drinks', stationId: 'cold', price: 450, prepMinutes: 2 },
  ],
  settings: { ...structuredClone(seedData.settings), currency: { code: 'USD', locale: 'en-US', decimals: 2 }, categories: [{ id: 'mains', name: 'Meals' }, { id: 'drinks', name: 'Drinks' }] },
}
const event = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>): Extract<DomainEvent, { type: T }> => ({ type, id, ts, actorId: 'fixture-actor', ...fields } as Extract<DomainEvent, { type: T }>)
const snapshots: OrderLineSnapshot[] = fixture.menu.map((item, index) => ({ id: `line-${index}`, itemId: item.id, name: item.name, quantity: 1, price: item.price, stationId: item.stationId, prepMinutes: item.prepMinutes, half: false, status: 'active' }))

function startedState() {
  const tableId = fixture.tables[0]!.id
  const visitId = 'visit-one'
  const session = event('SESSION_STARTED', 'session', 1, { tableId, visitId })
  return { tableId, visitId, state: reducer(initialState(fixture), { ...session, actorId: `guest:${tableId}` }) }
}

describe('event reducer and selectors', () => {
  it('fans one order out to the configured stations', () => {
    const { tableId, visitId, state } = startedState()
    const ordered = reducer(state, event('ORDER_PLACED', 'order-event', 2, { tableId, visitId, orderId: 'order-one', roundId: 'round-one', items: snapshots }))
    const sent = reducer(ordered, event('SENT_TO_KITCHEN', 'send-event', 3, { orderId: 'order-one' }))
    expect(Object.keys(ticketsByStation(sent))).toEqual(['hot', 'cold'])
    expect(ticketsByStation(sent).hot?.[0]?.itemIds).toEqual(['line-0'])
  })

  it('ignores duplicate event ids', () => {
    const { tableId, visitId, state } = startedState()
    const placed = event('ORDER_PLACED', 'duplicate', 2, { tableId, visitId, orderId: 'order-one', roundId: 'round-one', items: snapshots })
    const first = reducer(state, placed)
    expect(reducer(first, placed)).toBe(first)
  })

  it('applies help and bill priority over active table work', () => {
    const { tableId, visitId, state } = startedState()
    expect(selectTableState(tableId, state)).toBe('ORDERING')
    const sent = reducer(reducer(state, event('ORDER_PLACED', 'place', 2, { tableId, visitId, orderId: 'order-one', roundId: 'round-one', items: snapshots })), event('SENT_TO_KITCHEN', 'send', 3, { orderId: 'order-one' }))
    expect(selectTableState(tableId, sent)).toBe('COOKING')
    const help = reducer(sent, event('HELP_CALLED', 'help', 4, { tableId, kind: 'call' }))
    expect(selectTableState(tableId, help)).toBe('HELP')
    const bill = reducer(help, event('HELP_CALLED', 'bill', 5, { tableId, kind: 'bill' }))
    expect(selectTableState(tableId, bill)).toBe('HELP')
    expect(selectTablePhase(tableId, bill)).toBe('BILL')
  })

  it('restores the supplied seed after reset', () => {
    const state = startedState().state
    const reset = reducer(state, event('RESET', 'reset', 99, {}))
    expect(reset.tables).toEqual(initialState(fixture).tables)
    expect(reset.appliedIds).toEqual(new Set(['reset']))
  })

  it('uses deterministic last-write-wins for concurrent menu edits', () => {
    const item = fixture.menu[0]!
    const a = event('MENU_ITEM_SAVED', 'edit-a', 30, { item: { ...item, price: 1500 } })
    const z = event('MENU_ITEM_SAVED', 'edit-z', 30, { item: { ...item, price: 1700 } })
    expect(replay([a, z], fixture).menu[item.id]?.price).toBe(1700)
    expect(replay([z, a], fixture).menu[item.id]?.price).toBe(1700)
    const older = event('MENU_ITEM_SAVED', 'newer-arrives-late', 20, { item: { ...item, price: 999 } })
    expect(reducer(reducer(initialState(fixture), z), older).menu[item.id]?.price).toBe(1700)
  })
})

describe('money rules', () => {
  it('calculates integer minor-unit totals, configured tax, and split remainder', () => {
    expect(subtotal(snapshots)).toBe(1749)
    const settings = { ...fixture.settings, taxPercent: 10 }
    expect(calculateBill(snapshots, settings)).toEqual({ subtotal: 1749, serviceCharge: 0, tax: 175, total: 1924 })
    expect(splitAmount(1201, 2)).toEqual([601, 600])
  })
  it('calculates tip from a minor-unit share', () => { expect(tipAmount(1299, 10)).toBe(130) })
})
