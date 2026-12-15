import { describe, expect, it } from 'vitest'
import type { DomainEvent } from '../src/core/events'
import { initialState, reducer } from '../src/core/reducer'
import { roleCan } from '../src/core/selectors'
import { validateStaff } from '../src/core/validation'
import { autoCompleteTickets } from '../src/demo/runtime'
import { seedData } from '../src/data/seed'

const evt = <T extends DomainEvent['type']>(type: T, id: string, ts: number, fields: Omit<Extract<DomainEvent, { type: T }>, 'type' | 'id' | 'ts' | 'actorId'>) => ({ type, id, ts, actorId: 'fixture', ...fields } as Extract<DomainEvent, { type: T }>)

describe('Admin regressions', () => {
  it('guards Admin routes while allowing its pages and manager workspaces', () => {
    expect(roleCan('Admin', '/admin/settings')).toBe(true)
    expect(roleCan('Admin', '/manager/menu')).toBe(true)
    expect(roleCan('Admin', '/manager')).toBe(true)
    expect(roleCan('Admin', '/staff/floor')).toBe(false)
    expect(roleCan('Manager', '/admin/settings')).toBe(false)
  })

  it('does not autonomously finish kitchen tickets when autopilot is off', () => {
    const tableId = seedData.tables[0]!.id
    const dish = seedData.menu[0]!
    const visitId = 'visit:auto-ticket'
    const item = { id: 'line:auto', itemId: dish.id, name: dish.name, quantity: 1, price: dish.price, stationId: dish.stationId, prepMinutes: 1, half: false, status: 'active' as const }
    let state = initialState({ ...seedData, settings: { ...seedData.settings, demo: { ...seedData.settings.demo, autopilot: false } } })
    state = reducer(state, evt('SESSION_STARTED', 'auto-session', 1, { tableId, visitId }))
    state = reducer(state, evt('ORDER_PLACED', 'auto-order', 2, { tableId, visitId, orderId: 'order:auto', roundId: 'round:auto', items: [item] }))
    state = reducer(state, evt('SENT_TO_KITCHEN', 'auto-send', 3, { orderId: 'order:auto' }))
    const emitted: DomainEvent[] = []
    autoCompleteTickets(state, Date.now() + 120_000, event => emitted.push(event))
    expect(emitted).toEqual([])
  })

  it('requires at least one station for Cook accounts', () => {
    const cook = { ...seedData.staff.find(person => person.role === 'Cook')!, stationIds: [] }
    expect(validateStaff(cook)).toContain('Choose at least one kitchen station for a Cook.')
    expect(validateStaff({ ...cook, stationIds: [seedData.stations[0]!.id] })).not.toContain('Choose at least one kitchen station for a Cook.')
  })
})
