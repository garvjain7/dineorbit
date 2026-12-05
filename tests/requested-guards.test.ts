import { describe, expect, it } from 'vitest'
import type { DomainEvent, SeedData } from '../src/core/events'
import { initialState, reducer } from '../src/core/reducer'
import { selectVisitBill } from '../src/core/selectors'
import { seedData } from '../src/data/seed'

const fixture: SeedData = {
  ...structuredClone(seedData),
  tables: Array.from({ length: 12 }, (_, index) => ({ id: `fixture-table-${index + 1}`, name: `Dining ${index + 1}` })),
  stations: [{ id: 'fixture-hot', name: 'Hot prep' }, { id: 'fixture-cold', name: 'Cold prep' }],
  menu: [{ id: 'fixture-dish', name: 'Test bowl', price: 1275, categoryId: 'fixture-category', stationId: 'fixture-hot', prepMinutes: 7 }],
  settings: {
    ...structuredClone(seedData.settings),
    currency: { code: 'USD', locale: 'en-US', decimals: 2 },
    categories: [{ id: 'fixture-category', name: 'Fixture category' }],
  },
}

const event = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>): Extract<DomainEvent, { type: T }> => ({ type, id, ts, actorId: 'fixture-actor', ...fields } as Extract<DomainEvent, { type: T }>)

function orderedFixture() {
  const tableId = fixture.tables[0]!.id
  const visitId = 'fixture-visit'
  const state = reducer(initialState(fixture), event('SESSION_STARTED', 'fixture-session', 1, { tableId, visitId }))
  const placed = reducer(state, event('ORDER_PLACED', 'fixture-place', 2, {
    tableId,
    visitId,
    orderId: 'fixture-order',
    roundId: 'fixture-round',
    items: [{ id: 'fixture-line', itemId: fixture.menu[0]!.id, name: fixture.menu[0]!.name, quantity: 1, price: fixture.menu[0]!.price, stationId: fixture.menu[0]!.stationId, prepMinutes: fixture.menu[0]!.prepMinutes, half: false, status: 'active' }],
  }))
  return { tableId, visitId, placed }
}

function escapeRegExp(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') }

describe('source hardcode guard', () => {
  it('keeps currency, amount and seeded business-name literals out of core and features', () => {
    const seededNames = [
      ...seedData.tables.map(table => table.name),
      ...seedData.stations.map(station => station.name),
      ...seedData.menu.map(item => item.name),
      ...seedData.staff.map(person => person.name),
      seedData.settings.restaurantName,
    ].filter(value => value.trim().length > 1)
    const sourceModules = {
      ...import.meta.glob('../src/core/**/*.{ts,tsx,js,jsx,css}', { eager: true, query: '?raw', import: 'default' }),
      ...import.meta.glob('../src/features/**/*.{ts,tsx,js,jsx,css}', { eager: true, query: '?raw', import: 'default' }),
    } as Record<string, string>
    const violations: string[] = []
    const currencySymbol = /[₹€£¥]|\$\s*\d|\d\s*\$|['"]\$\s*['"]/u
    const tableName = /\bT[1-6]\b/u
    const groupedAmount = /\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b/u
    const namedAmount = /\b(?:price|halfPrice|amount|subtotal|total|tax|tip)\b\s*(?::|=)\s*\d+(?:\.\d+)?/iu
    const amountCall = /\b(?:formatMoney|tipAmount|percentageAmount|calculateBill)\s*\(\s*\d+(?:\.\d+)?/iu
    const displayedAmount = />\s*\d{2,}(?:\.\d+)?\s*</u
    for (const [path, source] of Object.entries(sourceModules)) {
      if (currencySymbol.test(source)) violations.push(`${path}: currency symbol`)
      if (tableName.test(source)) violations.push(`${path}: fixed table label`)
      if (groupedAmount.test(source) || namedAmount.test(source) || amountCall.test(source) || displayedAmount.test(source)) violations.push(`${path}: hardcoded amount`)
      for (const name of seededNames) {
        if (new RegExp(`(?<![\\p{L}\\p{N}_-])${escapeRegExp(name)}(?![\\p{L}\\p{N}_-])`, 'iu').test(source)) {
          violations.push(`${path}: seeded business literal ${name}`)
          break
        }
      }
    }
    expect(violations).toEqual([])
  })
})

describe('requested event rules with a varied fixture', () => {
  it('removes an item voided after send from the visit bill', () => {
    const { visitId, placed } = orderedFixture()
    const sent = reducer(placed, event('SENT_TO_KITCHEN', 'fixture-send', 3, { orderId: 'fixture-order' }))
    const voided = reducer(sent, event('ORDER_ITEM_VOIDED', 'fixture-void', 4, { orderId: 'fixture-order', itemId: 'fixture-line', reason: 'Guest changed the order' }))
    expect(voided.orders['fixture-order']?.items[0]?.status).toBe('voided')
    expect(selectVisitBill(voided, visitId)?.total).toBe(0)
  })

  it('keeps cash pending until a waiter confirms it', () => {
    const { visitId, placed } = orderedFixture()
    const diner = { id: 'fixture-diner', name: 'Test guest' }
    const withDiner = reducer(placed, event('DINERS_SET', 'fixture-diners', 3, { visitId, diners: [diner] }))
    const pending = reducer(withDiner, event('SHARE_CASH_REQUESTED', 'fixture-cash', 4, { visitId, dinerId: diner.id, amount: 1275 }))
    expect(pending.visits[visitId]?.payments[0]?.status).toBe('cash-pending')
    expect(pending.visits[visitId]?.status).toBe('open')
    const waiter = fixture.staff.find(person => person.role === 'Waiter')!
    const confirmation = { ...event('CASH_CONFIRMED', 'fixture-confirm', 5, { visitId, dinerId: diner.id, staffId: waiter.id }), actorId: waiter.id }
    const confirmed = reducer(pending, confirmation)
    expect(confirmed.visits[visitId]?.payments[0]?.status).toBe('paid')
    expect(confirmed.visits[visitId]?.payments[0]?.actorId).toBe(waiter.id)
    expect(confirmed.visits[visitId]?.status).toBe('closed')
  })

  it('prevents the last active admin from being removed or demoted', () => {
    const state = initialState(fixture)
    const admin = fixture.staff.find(person => person.role === 'Admin')!
    const removed = reducer(state, event('STAFF_REMOVED', 'fixture-remove-admin', 2, { staffId: admin.id }))
    const demoted = reducer(state, event('STAFF_SAVED', 'fixture-demote-admin', 2, { staff: { ...admin, role: 'Manager' } }))
    expect(removed.staff[admin.id]?.active).toBe(true)
    expect(demoted.staff[admin.id]?.role).toBe('Admin')
  })
})
