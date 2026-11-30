import { create } from 'zustand'
import type { DomainEvent, EditableMenuItem, RestaurantSettings, SeedData, StaffAccount, TableId } from './events'
import type { AppState } from './reducer'
import { initialState, reducer, replay } from './reducer'
import { createEventStore, type EventStore } from './storage'
import { selectCart, snapshotOrderLines, validateItem, type CartLine } from './menu'
import { can, getSessionAccountId, validateStaffSave } from './access'
import { seedData } from '../data/seed'

export type ActionResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string }
type StoreShape = {
  domain: AppState
  addDish: (item: EditableMenuItem, actorId?: string) => ActionResult
  editDish: (item: EditableMenuItem, actorId?: string) => ActionResult
  setAvailability: (itemId: string, available: boolean, actorId?: string) => ActionResult
  archiveDish: (itemId: string, actorId?: string) => ActionResult
  saveTable: (table: { id: string; name: string }, actorId?: string) => ActionResult
  removeTable: (tableId: string, actorId?: string) => ActionResult
  saveStation: (station: { id: string; name: string }, actorId?: string) => ActionResult
  removeStation: (stationId: string, actorId?: string) => ActionResult
  saveSettings: (settings: RestaurantSettings, actorId?: string) => ActionResult
  renameRestaurant: (name: string, actorId?: string) => ActionResult
  saveStaff: (staff: Omit<StaffAccount, 'active'>, actorId?: string) => ActionResult
  removeStaff: (staffId: string, actorId?: string) => ActionResult
  startSession: (tableId: TableId) => string | undefined
  placeOrder: (cart: CartLine[], tableId: TableId, visitId?: string) => ActionResult<string>
  sendToKitchen: (orderId: string, actorId?: string) => ActionResult
  markTicketDone: (ticketId: string, actorId?: string) => ActionResult
  resetDemo: () => void
  eventStore: EventStore
}

export function createDineOrbitStore(seed: SeedData = seedData, eventStore = createEventStore()) {
  const id = () => globalThis.crypto.randomUUID()
  const actor = (actorId?: string) => actorId ?? getSessionAccountId() ?? 'seed-admin'
  const emit = (event: DomainEvent, persist = true) => eventStore.append(event, { persist })
  return create<StoreShape>((set, get) => {
    const initial = replay(eventStore.read(), seed)
    eventStore.subscribe(event => set(current => ({ domain: reducer(current.domain, event) })))
    const authorized = (actorId: string, capability: Parameters<typeof can>[1]): boolean => {
      const role = get().domain.staff[actorId]?.role ?? (actorId.startsWith('guest:') ? 'Guest' : undefined)
      return Boolean(role && can(role, capability))
    }
    const base = (type: DomainEvent['type'], actorId: string, payload: Record<string, unknown> = {}): DomainEvent => ({ id: id(), ts: Date.now(), actorId, type, ...payload } as DomainEvent)
    return {
      domain: initial,
      eventStore,
      addDish(item, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot edit the menu.' }
        const errors = validateItem(item, get().domain)
        if (errors.length) return { ok: false, error: errors.join(' ') }
        if (get().domain.menu[item.id]) return { ok: false, error: 'That menu item already exists.' }
        emit(base('MENU_ITEM_SAVED', by, { item }))
        return { ok: true, value: undefined }
      },
      editDish(item, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot edit the menu.' }
        if (!get().domain.menu[item.id] || get().domain.menu[item.id]?.archived) return { ok: false, error: 'This menu item is no longer available to edit.' }
        const errors = validateItem(item, get().domain)
        if (errors.length) return { ok: false, error: errors.join(' ') }
        emit(base('MENU_ITEM_SAVED', by, { item }))
        return { ok: true, value: undefined }
      },
      setAvailability(itemId, available, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'mark-unavailable') && !authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot change item availability.' }
        emit(base('ITEM_AVAILABILITY_SET', by, { itemId, available })); return { ok: true, value: undefined }
      },
      archiveDish(itemId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot archive menu items.' }
        emit(base('MENU_ITEM_REMOVED', by, { itemId })); return { ok: true, value: undefined }
      },
      saveTable(table, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'table-edit')) return { ok: false, error: 'This role cannot edit tables.' }
        if (!table.id.trim() || !table.name.trim()) return { ok: false, error: 'Table id and name are required.' }
        emit(base('TABLE_SAVED', by, { table })); return { ok: true, value: undefined }
      },
      removeTable(tableId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'table-edit')) return { ok: false, error: 'This role cannot remove tables.' }
        if (get().domain.openVisitByTable[tableId]) return { ok: false, error: 'This table has an open visit and cannot be removed yet.' }
        emit(base('TABLE_REMOVED', by, { tableId })); return { ok: true, value: undefined }
      },
      saveStation(station, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'table-edit')) return { ok: false, error: 'This role cannot edit kitchen stations.' }
        if (!station.id.trim() || !station.name.trim()) return { ok: false, error: 'Station id and name are required.' }
        emit(base('STATION_SAVED', by, { station })); return { ok: true, value: undefined }
      },
      removeStation(stationId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'table-edit')) return { ok: false, error: 'This role cannot remove kitchen stations.' }
        if (Object.values(get().domain.menu).some(item => !item.archived && item.stationId === stationId) || (get().domain.ticketsByStation[stationId] ?? []).some(ticket => !ticket.doneAt)) return { ok: false, error: 'Reassign dishes and finish tickets before removing this station.' }
        emit(base('STATION_REMOVED', by, { stationId })); return { ok: true, value: undefined }
      },
      saveSettings(settings, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'settings-edit')) return { ok: false, error: 'This role cannot edit settings.' }
        emit(base('SETTINGS_SAVED', by, { settings })); return { ok: true, value: undefined }
      },
      renameRestaurant(name, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'settings-edit')) return { ok: false, error: 'This role cannot rename the restaurant.' }
        if (!name.trim()) return { ok: false, error: 'Restaurant name is required.' }
        emit(base('RESTAURANT_RENAMED', by, { name: name.trim() })); return { ok: true, value: undefined }
      },
      saveStaff(staff, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'staff-edit')) return { ok: false, error: 'This role cannot manage staff accounts.' }
        const errors = validateStaffSave(get().domain, staff)
        if (errors.length) return { ok: false, error: errors.join(' ') }
        emit(base('STAFF_SAVED', by, { staff })); return { ok: true, value: undefined }
      },
      removeStaff(staffId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'staff-edit')) return { ok: false, error: 'This role cannot manage staff accounts.' }
        if (!get().domain.staff[staffId]?.active) return { ok: false, error: 'Staff account is not active.' }
        if (get().domain.staff[staffId]?.role === 'Admin' && Object.values(get().domain.staff).filter(item => item.active && item.role === 'Admin').length <= 1) return { ok: false, error: 'The last active Admin cannot be removed.' }
        emit(base('STAFF_REMOVED', by, { staffId })); return { ok: true, value: undefined }
      },
      startSession(tableId) {
        const state = get().domain
        if (state.openVisitByTable[tableId]) return state.openVisitByTable[tableId]
        if (!state.tables[tableId] || state.tables[tableId]?.archived) return undefined
        const visitId = `visit:${id()}`
        emit(base('SESSION_STARTED', `guest:${visitId}`, { tableId, visitId }))
        return visitId
      },
      placeOrder(cart, tableId, visitId) {
        const state = get().domain
        const by = actor('guest:current')
        if (!authorized(by, 'guest-order')) return { ok: false, error: 'This role cannot place guest orders.' }
        const activeVisitId = visitId ?? state.openVisitByTable[tableId]
        const visit = activeVisitId ? state.visits[activeVisitId] : undefined
        if (!visit || visit.tableId !== tableId || visit.status !== 'open') return { ok: false, error: 'Start or select an open table visit first.' }
        const result = selectCart(state, cart)
        if (!result.canPlace) return { ok: false, error: result.blocked[0]?.reason ?? 'Add an available menu item first.' }
        const eventId = id()
        const orderId = `order:${eventId}`
        const roundId = visit.roundIds.at(-1) ?? `round:${visit.id}:1`
        emit({ id: eventId, ts: Date.now(), actorId: by, type: 'ORDER_PLACED', tableId, visitId: visit.id, orderId, roundId, items: snapshotOrderLines(result, orderId) })
        if (state.settings.demo.autopilot) {
          const autopilotWaiter = Object.values(state.staff).find(account => account.active && account.role === 'Waiter')
          globalThis.setTimeout(() => get().sendToKitchen(orderId, autopilotWaiter?.id), 3000 / state.settings.demo.speed)
        }
        return { ok: true, value: orderId }
      },
      sendToKitchen(orderId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'manual-order') && !authorized(by, 'settings-edit')) return { ok: false, error: 'This role cannot send orders to the kitchen.' }
        emit(base('SENT_TO_KITCHEN', by, { orderId })); return { ok: true, value: undefined }
      },
      markTicketDone(ticketId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'ticket-done')) return { ok: false, error: 'This role cannot complete kitchen tickets.' }
        emit(base('TICKET_DONE', by, { ticketId })); return { ok: true, value: undefined }
      },
      resetDemo() { eventStore.clear(); set({ domain: initialState(seed) }) },
    }
  })
}

export const useDineOrbitStore = createDineOrbitStore()
