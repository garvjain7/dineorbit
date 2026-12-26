import { describe, expect, it } from 'vitest'
import type { DomainEvent } from '../src/core/events'
import { initialState, reducer } from '../src/core/reducer'
import { selectFloorMapForStaff, selectWaiterDesk } from '../src/core/selectors'
import { seedData } from '../src/data/seed'

const waiterId = seedData.staff.find(staff => staff.role === 'Waiter')!.id
const firstTable = seedData.tables[0]!
const firstDish = seedData.menu.find(item => item.stationId === seedData.stations[0]?.id) ?? seedData.menu[0]!
const event = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>): Extract<DomainEvent, { type: T }> => ({ type, id, ts, actorId: `guest:${firstTable.id}`, ...fields } as Extract<DomainEvent, { type: T }>)

function cookingOrder() {
  const visitId = 'waiter-visit'
  let state = initialState(seedData)
  state = reducer(state, event('SESSION_STARTED', 'waiter-session', 1, { tableId: firstTable.id, visitId }))
  state = reducer(state, event('ORDER_PLACED', 'waiter-order', 2, {
    tableId: firstTable.id,
    visitId,
    orderId: 'waiter-order-id',
    roundId: 'waiter-round',
    items: [{ id: 'waiter-line', itemId: firstDish.id, name: firstDish.name, quantity: 1, price: firstDish.price, stationId: firstDish.stationId, prepMinutes: firstDish.prepMinutes, half: false, status: 'active' }],
  }))
  state = reducer(state, event('SENT_TO_KITCHEN', 'waiter-send', 3, { orderId: 'waiter-order-id' }))
  return state
}

describe('waiter workspace selectors', () => {
  it('keeps cooking orders out of Served and promotes ready orders to urgent actions', () => {
    const state = cookingOrder()
    const cooking = selectWaiterDesk(state, waiterId, 10)
    expect(cooking.cookingOrders.map(order => order.id)).toEqual(['waiter-order-id'])
    expect(cooking.servedOrders).toHaveLength(0)
    expect(cooking.urgentOrders).toHaveLength(0)

    const ready = reducer(state, event('TICKET_DONE', 'waiter-ticket-done', 4, { ticketId: `auto:sent:waiter-order-id:${firstDish.stationId}` }))
    const desk = selectWaiterDesk(ready, waiterId, 10)
    expect(desk.cookingOrders).toHaveLength(0)
    expect(desk.urgentOrders.map(order => order.id)).toEqual(['waiter-order-id'])
    expect(desk.urgentOrders[0]?.statusLabel).toBe('Ready to serve')
  })

  it('defaults the floor map to a ready table and prioritizes a help request', () => {
    const state = cookingOrder()
    const ready = reducer(state, event('TICKET_DONE', 'waiter-ready-ticket', 4, { ticketId: `auto:sent:waiter-order-id:${firstDish.stationId}` }))
    expect(selectFloorMapForStaff(ready, waiterId, 10).defaultTableId).toBe(firstTable.id)
    const help = reducer(ready, event('HELP_CALLED', 'waiter-help', 5, { tableId: firstTable.id, kind: 'call' }))
    expect(selectFloorMapForStaff(help, waiterId, 10).tables[0]?.status).toBe('HELP')
    expect(selectFloorMapForStaff(help, waiterId, 10).defaultTableId).toBe(firstTable.id)
  })
})
