import { describe, expect, it, vi } from 'vitest'
import type { DomainEvent, OrderLineSnapshot } from '../src/core/events'
import { initialState, reducer } from '../src/core/reducer'
import { selectEventAnnouncement, selectGuestOrderConfirmation, selectGuestOrderStatus, selectKitchenForStaff, selectManagerSummary, selectOpenVisitId, selectTablePhase, selectTableState } from '../src/core/selectors'
import { seedData } from '../src/data/seed'
import { AmbientSimulator } from '../src/demo/ambientSimulator'
import { createRateLimiter } from '../server/rateLimit'
import { can, canAccessPath } from '../src/core/access'
import { createDineOrbitStore } from '../src/core/store'
import { createEventStore } from '../src/core/storage'

const baseEvent = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>): Extract<DomainEvent, { type: T }> => ({ type, id, ts, actorId: 'fixture-actor', ...fields } as Extract<DomainEvent, { type: T }>)
const tableId = seedData.tables[0]!.id
const visitId = 'visit:claims'
const item = seedData.menu[0]!
const line: OrderLineSnapshot = { id: 'line:claims', itemId: item.id, name: item.name, quantity: 2, price: item.price, stationId: item.stationId, prepMinutes: item.prepMinutes, half: false, status: 'active' }

function opened() {
  return reducer(initialState(seedData), baseEvent('SESSION_STARTED', 'session:claims', 1, { tableId, visitId }))
}
function ordered(state = opened(), id = 'order:claims', ts = 2) {
  return reducer(state, baseEvent('ORDER_PLACED', `placed:${id}`, ts, { tableId, visitId, orderId: id, roundId: 'round:1', items: [{ ...line, id: `${id}:line` }] }))
}
function cooked(state = ordered(), orderId = 'order:claims') {
  return reducer(reducer(state, baseEvent('SENT_TO_KITCHEN', `sent:${orderId}`, 3, { orderId })), baseEvent('TICKET_DONE', `done:${orderId}`, 4, { ticketId: `auto:sent:${orderId}:${item.stationId}` }))
}

describe('verified review prompt regressions', () => {
  it('emits SPLIT_SET when guest bill participants are saved', () => {
    const store = createDineOrbitStore(seedData, createEventStore(undefined, undefined))
    const visit = store.getState().startSession(tableId)
    expect(visit).toBeDefined()
    expect(store.getState().setGuestDiners(visit!, ['A', 'B']).ok).toBe(true)
    expect(store.getState().eventStore.read().map(event => event.type)).toEqual(['SESSION_STARTED', 'DINERS_SET', 'SPLIT_SET'])
  })

  it('settles all equal bill shares and closes the visit', () => {
    let state = cooked()
    const diners = [{ id: 'diner:a', name: 'A' }, { id: 'diner:b', name: 'B' }]
    state = reducer(state, baseEvent('DINERS_SET', 'diners:claims', 5, { visitId, diners }))
    expect(state.visits[visitId]?.shares).toEqual([])
    const shares = diners.map(diner => ({ dinerId: diner.id, weight: 1 }))
    state = reducer(state, baseEvent('SPLIT_SET', 'split:claims', 6, { visitId, shares }))
    const due = Math.round(item.price * 2)
    const shareA = Math.ceil(due / 2)
    const shareB = due - shareA
    state = reducer(state, baseEvent('SHARE_PAID', 'paid:a', 7, { visitId, dinerId: 'diner:a', amount: shareA, method: seedData.settings.paymentMethods[0]! }))
    state = reducer(state, baseEvent('SHARE_PAID', 'paid:b', 8, { visitId, dinerId: 'diner:b', amount: shareB, method: seedData.settings.paymentMethods[0]! }))
    expect(state.visits[visitId]?.status).toBe('closed')
    const manager = Object.values(state.staff).find(person => person.role === 'Manager')!
    expect(selectEventAnnouncement(state, baseEvent('SHARE_PAID', 'paid:b', 8, { visitId, dinerId: 'diner:b', amount: shareB, method: seedData.settings.paymentMethods[0]! }), 'Manager', manager.id)).toContain('fully paid')
  })

  it('assigns concurrent order numbers deterministically regardless of arrival order', () => {
    const initial = opened()
    const later = baseEvent('ORDER_PLACED', 'place:z', 10, { tableId, visitId, orderId: 'order:z', roundId: 'round:1', items: [{ ...line, id: 'z-line' }] })
    const earlier = baseEvent('ORDER_PLACED', 'place:a', 10, { tableId, visitId, orderId: 'order:a', roundId: 'round:1', items: [{ ...line, id: 'a-line' }] })
    const forward = reducer(reducer(initial, later), earlier)
    const reverse = reducer(reducer(initial, earlier), later)
    expect(forward.orders['order:a']?.orderNo).toBe(seedData.settings.orderNumberStart)
    expect(forward.orders['order:z']?.orderNo).toBe(seedData.settings.orderNumberStart + 1)
    expect(Object.fromEntries(Object.entries(forward.orders).map(([id, order]) => [id, order.orderNo]))).toEqual(Object.fromEntries(Object.entries(reverse.orders).map(([id, order]) => [id, order.orderNo])))
  })

  it('hides cancelled and voided lines from kitchen ticket details', () => {
    let state = ordered()
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'send:claims', 3, { orderId: 'order:claims' }))
    state = reducer(state, baseEvent('ORDER_ITEM_VOIDED', 'void:claims', 4, { orderId: 'order:claims', itemId: 'order:claims:line', reason: 'Unavailable' }))
    const cook = Object.values(state.staff).find(person => person.role === 'Cook' && person.stationIds.includes(item.stationId))!
    expect(selectKitchenForStaff(state, cook.id, 5).flatMap(station => station.tickets).flatMap(ticket => ticket.items)).toEqual([])
  })

  it('keeps ambient demo visits out of the guest table-confirmation flow', () => {
    let state = initialState(seedData)
    const simulator = new AmbientSimulator(() => state, event => { state = reducer(state, event) }, () => 1)
    expect(simulator.simulateGuestAtTable(tableId, item.id)).toBe(true)
    expect(selectOpenVisitId(state, tableId)).toBeUndefined()
  })

  it('does not let ambient simulation fill every table while a simulated visit is active', () => {
    let state = initialState(seedData)
    const simulator = new AmbientSimulator(() => state, event => { state = reducer(state, event) }, () => 1)
    simulator.tick()
    simulator.tick()
    expect(Object.values(state.visits).filter(visit => visit.startedBy === 'simulator' && visit.status === 'open')).toHaveLength(1)
  })

  it('supports another order round in an open visit and a fresh visit after clearance', () => {
    let state = ordered()
    const secondRound = baseEvent('ROUND_ADDED', 'round:second', 3, { visitId, roundId: 'round:2' })
    state = reducer(state, secondRound)
    const secondOrder = baseEvent('ORDER_PLACED', 'placed:second', 4, { tableId, visitId, orderId: 'order:second', roundId: 'round:2', items: [{ ...line, id: 'second-line' }] })
    state = reducer(state, secondOrder)
    expect(state.visits[visitId]?.roundIds).toContain('round:2')
    expect(state.visits[visitId]?.orderIds).toContain('order:second')
    state = reducer(state, baseEvent('ORDER_ITEM_CANCELLED', 'cancel:first-round', 4, { orderId: 'order:claims', itemId: 'order:claims:line' }))
    state = reducer(state, baseEvent('ORDER_ITEM_CANCELLED', 'cancel:second-round', 5, { orderId: 'order:second', itemId: 'second-line' }))
    state = reducer(state, baseEvent('TABLE_CLEARED', 'cleared:claims', 6, { tableId, visitId }))
    const nextVisit = reducer(state, baseEvent('SESSION_STARTED', 'session:next', 7, { tableId, visitId: 'visit:next' }))
    expect(nextVisit.occupiedVisitByTable[tableId]).toBe('visit:next')
  })

  it('reports served order as eating on the guest screen', () => {
    let state = cooked()
    state = reducer(state, baseEvent('SERVED', 'served:claims', 5, { orderId: 'order:claims' }))
    expect(selectGuestOrderStatus(state, 'order:claims', 6)?.label).toBe('Eating')
  })

  it('counts only active lines on the guest confirmation', () => {
    let state = ordered()
    state = reducer(state, baseEvent('ORDER_ITEM_CANCELLED', 'cancel:claims', 3, { orderId: 'order:claims', itemId: 'order:claims:line' }))
    expect(selectGuestOrderConfirmation(state, 'order:claims')?.itemCount).toBe(0)
  })

  it('does not allow a second waiter to replace the current on-way claim', () => {
    let state = opened()
    state = reducer(state, baseEvent('HELP_CALLED', 'help:claims', 2, { tableId, kind: 'call' }))
    state = reducer(state, baseEvent('WAITER_ON_WAY', 'claim:first', 3, { tableId, staffId: 'waiter-first' }))
    state = reducer(state, baseEvent('WAITER_ON_WAY', 'claim:second', 4, { tableId, staffId: 'waiter-second' }))
    expect(state.help[tableId]?.staffId).toBe('waiter-first')
  })

  it('shows partial station completion instead of only Cooking', () => {
    const other = seedData.menu.find(entry => entry.stationId !== item.stationId)
    if (!other) return
    const secondLine: OrderLineSnapshot = { ...line, id: 'line:other', itemId: other.id, name: other.name, stationId: other.stationId }
    let state = opened()
    state = reducer(state, baseEvent('ORDER_PLACED', 'place:partial', 2, { tableId, visitId, orderId: 'order:partial', roundId: 'round:1', items: [line, secondLine] }))
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'send:partial', 3, { orderId: 'order:partial' }))
    const stationTicket = state.ticketsByStation[item.stationId]![0]!
    state = reducer(state, baseEvent('TICKET_DONE', 'done:partial', 4, { ticketId: stationTicket.id }))
    expect(selectGuestOrderStatus(state, 'order:partial', 5)?.detail).toContain('1 of 2')
  })

  it('exposes bill state separately from the help overlay', () => {
    let state = cooked()
    state = reducer(state, baseEvent('HELP_CALLED', 'bill-help', 5, { tableId, kind: 'bill' }))
    expect(selectTableState(tableId, state)).toBe('HELP')
    expect(selectTablePhase(tableId, state)).toBe('BILL')
  })

  it('keeps an unsubmitted guest visit in ORDERING until a waiter clears it', () => {
    const state = reducer(initialState(seedData), { id: 'guest-ordering-session', ts: 1, actorId: `guest:${tableId}`, type: 'SESSION_STARTED', tableId, visitId })
    expect(selectTablePhase(tableId, state)).toBe('ORDERING')
  })

  it('includes submitted guest ratings in the manager summary', () => {
    let state = opened()
    state = reducer(state, baseEvent('RATED', 'rating:manager-summary', 9, { visitId, stars: 4 }))
    const manager = Object.values(state.staff).find(person => person.role === 'Manager')!
    expect(selectManagerSummary(state, manager.id).ratings).toEqual(expect.arrayContaining([
      expect.objectContaining({ stars: 4, tableName: seedData.tables[0]!.name }),
    ]))
  })

  it('announces payment, meal, clearance, and rating transitions to staff', () => {
    const state = opened()
    const manager = Object.values(state.staff).find(person => person.role === 'Manager')!
    const transitions: DomainEvent[] = [
      baseEvent('SHARE_CASH_REQUESTED', 'announce-cash', 2, { visitId, dinerId: 'diner:a', amount: 10 }),
      baseEvent('SHARE_PAID', 'announce-paid', 3, { visitId, dinerId: 'diner:a', amount: 10, method: 'Card' }),
      baseEvent('CASH_CONFIRMED', 'announce-confirm', 4, { visitId, dinerId: 'diner:a', staffId: manager.id }),
      baseEvent('MEAL_FINISHED', 'announce-meal', 5, { visitId, staffId: manager.id }),
      baseEvent('TABLE_CLEARED', 'announce-clear', 6, { tableId, visitId }),
      baseEvent('RATED', 'announce-rating', 7, { visitId, stars: 5 }),
    ]
    const announcements = transitions.map(event => selectEventAnnouncement(state, event, 'Manager', manager.id))
    expect(announcements).toHaveLength(6)
    expect(announcements.every(Boolean)).toBe(true)
  })

  it('announces cancelled and voided items only to cooks responsible for that station', () => {
    let state = ordered()
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'send:toast-scope', 3, { orderId: 'order:claims' }))
    const voidEvent = baseEvent('ORDER_ITEM_VOIDED', 'void:toast-scope', 4, { orderId: 'order:claims', itemId: 'order:claims:line', reason: 'Unavailable' })
    const assignedCook = Object.values(state.staff).find(person => person.role === 'Cook' && person.stationIds.includes(item.stationId))!
    const otherCook = Object.values(state.staff).find(person => person.role === 'Cook' && !person.stationIds.includes(item.stationId))
    expect(selectEventAnnouncement(state, voidEvent, 'Cook', assignedCook.id)).toContain('voided')
    if (otherCook) expect(selectEventAnnouncement(state, voidEvent, 'Cook', otherCook.id)).toBeUndefined()
    const cancelEvent = baseEvent('ORDER_ITEM_CANCELLED', 'cancel:toast-scope', 4, { orderId: 'order:claims', itemId: 'order:claims:line' })
    const unsent = ordered()
    expect(selectEventAnnouncement(unsent, cancelEvent, 'Waiter', Object.values(state.staff).find(person => person.role === 'Waiter')!.id)).toContain('cancelled')
  })

  it('scales kitchen urgency thresholds with demo speed', () => {
    let state = reducer(opened(), baseEvent('ORDER_PLACED', 'place:urgency', 2, { tableId, visitId, orderId: 'order:urgency', roundId: 'round:1', items: [line] }))
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'send:urgency', 3, { orderId: 'order:urgency' }))
    state.settings.demo.speed = 12
    const cook = Object.values(state.staff).find(person => person.role === 'Cook' && person.stationIds.includes(item.stationId))!
    const ticket = selectKitchenForStaff(state, cook.id, 3 + 15_000).flatMap(station => station.tickets)[0]
    expect(ticket?.urgency).toBe('warning')
  })

  it('keeps active kitchen tickets ahead of ready tickets and searches ticket content', () => {
    let state = opened()
    const place = (orderId: string, lineId: string, ts: number) => baseEvent('ORDER_PLACED', `place:${orderId}`, ts, { tableId, visitId, orderId, roundId: `round:${orderId}`, items: [{ ...line, id: lineId }] })
    state = reducer(state, place('order:kitchen-first', 'line:kitchen-first', 2))
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'send:kitchen-first', 3, { orderId: 'order:kitchen-first' }))
    state = reducer(state, place('order:kitchen-second', 'line:kitchen-second', 4))
    state = reducer(state, baseEvent('SENT_TO_KITCHEN', 'send:kitchen-second', 5, { orderId: 'order:kitchen-second' }))
    state = reducer(state, baseEvent('TICKET_DONE', 'done:kitchen-first', 6, { ticketId: `auto:sent:order:kitchen-first:${item.stationId}` }))
    const cook = Object.values(state.staff).find(person => person.role === 'Cook' && person.stationIds.includes(item.stationId))!
    const [station] = selectKitchenForStaff(state, cook.id, 7, item.name)
    expect(station?.tickets.map(ticket => ticket.key)).toEqual([`auto:sent:order:kitchen-second:${item.stationId}`])
    expect(station?.readyTickets.map(ticket => ticket.key)).toEqual([`auto:sent:order:kitchen-first:${item.stationId}`])
    expect(selectKitchenForStaff(state, cook.id, 7, 'not a real dish')[0]?.totalMatchCount).toBe(0)
  })

  it('does not let the ambient simulator open a physical occupied table', () => {
    const state = opened()
    const emit = vi.fn()
    const simulator = new AmbientSimulator(() => state, emit, () => 10)
    expect(simulator.simulateGuestAtTable(tableId, item.id)).toBe(false)
    expect(emit).not.toHaveBeenCalled()
  })

  it('rate limits bill email requests by caller and address', () => {
    let now = 0
    const allow = createRateLimiter(2, 1000, () => now)
    expect(allow('client:guest@example.test')).toBe(true)
    expect(allow('client:guest@example.test')).toBe(true)
    expect(allow('client:guest@example.test')).toBe(false)
    now = 1000
    expect(allow('client:guest@example.test')).toBe(true)
  })

  it('exposes the stations page to Managers and item availability to Cooks', () => {
    expect(canAccessPath('Manager', '/manager/stations')).toBe(true)
    expect(can('Cook', 'mark-unavailable')).toBe(true)
  })
})
