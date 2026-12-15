import { create } from 'zustand'
import type { DomainEvent, EditableMenuItem, RestaurantSettings, SeedData, StaffAccount, TableId } from './events'
import type { AppState } from './reducer'
import { initialState, isTableNumberInUse, reducer, replay } from './reducer'
import { createEventStore, type EventStore } from './storage'
import { selectCart, snapshotOrderLines, validateItem, type CartLine } from './menu'
import { selectShareAmounts } from './selectors'
import { authenticate, can, getSessionAccountId, setSessionAccountId, validateStaffSave } from './access'
import { seedData } from '../data/seed'

export type ActionResult<T = undefined> = { ok: true; value: T } | { ok: false; error: string }
type StoreShape = {
  domain: AppState
  sessionAccountId?: string
  signIn: (username: string, password: string) => ActionResult<string>
  signOut: () => void
  addDish: (item: EditableMenuItem, actorId?: string) => ActionResult
  editDish: (item: EditableMenuItem, actorId?: string) => ActionResult
  setAvailability: (itemId: string, available: boolean, actorId?: string) => ActionResult
  archiveDish: (itemId: string, actorId?: string) => ActionResult
  saveTable: (table: { id: string; name: string; tableNumber?: number }, actorId?: string) => ActionResult
  removeTable: (tableId: string, actorId?: string) => ActionResult
  saveStation: (station: { id: string; name: string }, actorId?: string) => ActionResult
  removeStation: (stationId: string, actorId?: string) => ActionResult
  saveSettings: (settings: RestaurantSettings, actorId?: string) => ActionResult
  renameRestaurant: (name: string, actorId?: string) => ActionResult
  saveStaff: (staff: Omit<StaffAccount, 'active'>, actorId?: string) => ActionResult
  removeStaff: (staffId: string, actorId?: string) => ActionResult
  startSession: (tableId: TableId, actorId?: string) => string | undefined
  placeOrder: (cart: CartLine[], tableId: TableId, visitId?: string) => ActionResult<string>
  sendToKitchen: (orderId: string, actorId?: string) => ActionResult
  markServed: (orderId: string, actorId?: string) => ActionResult
  markMealFinished: (visitId: string, actorId?: string) => ActionResult
  clearTable: (tableId: string, visitId: string, actorId?: string) => ActionResult
  markTicketDone: (ticketId: string, actorId?: string) => ActionResult
  cancelOrderItem: (orderId: string, itemId: string, actorId?: string) => ActionResult
  voidOrderItem: (orderId: string, itemId: string, reason: string, actorId?: string) => ActionResult
  placeManualOrder: (cart: CartLine[], tableId: TableId, actorId?: string) => ActionResult<string>
  answerHelp: (tableId: TableId, atTable: boolean, actorId?: string) => ActionResult
  callForHelp: (tableId: TableId, kind: 'call' | 'water' | 'napkins' | 'bill') => ActionResult
  setGuestDiners: (visitId: string, names: string[]) => ActionResult
  setGuestTip: (visitId: string, percent: number) => ActionResult
  payGuestShare: (visitId: string, dinerId: string, method: string) => ActionResult
  rateVisit: (visitId: string, stars: number) => ActionResult
  confirmCash: (visitId: string, dinerId: string, actorId?: string) => ActionResult
  resetDemo: () => void
  eventStore: EventStore
}

export function createDineOrbitStore(seed: SeedData = seedData, eventStore = createEventStore()) {
  const id = () => globalThis.crypto.randomUUID()
  const actor = (actorId?: string) => actorId ?? getSessionAccountId() ?? ''
  const emit = (event: DomainEvent, persist = true) => eventStore.append(event, { persist })
  return create<StoreShape>((set, get) => {
    const initial = replay(eventStore.read(), seed)
    eventStore.subscribe(event => set(current => ({ domain: reducer(current.domain, event) })))
    const authorized = (actorId: string, capability: Parameters<typeof can>[1]): boolean => {
      if (actorId.startsWith('guest:')) return can('Guest', capability)
      const account = get().domain.staff[actorId]
      if (!account?.active || account.tenantId !== get().domain.tenantId) {
        if (get().sessionAccountId === actorId) { setSessionAccountId(undefined); set({ sessionAccountId: undefined }) }
        return false
      }
      return can(account.role, capability)
    }
    const base = (type: DomainEvent['type'], actorId: string, payload: Record<string, unknown> = {}): DomainEvent => ({ id: id(), ts: Date.now(), actorId, type, ...payload } as DomainEvent)
    const editBase = (type: DomainEvent['type'], actorId: string, key: string, payload: Record<string, unknown> = {}): DomainEvent => {
      const event = base(type, actorId, payload)
      const last = get().domain.edits[key]
      return { ...event, ts: Math.max(event.ts, (last?.ts ?? -1) + 1) }
    }
    return {
      domain: initial,
      sessionAccountId: getSessionAccountId(),
      eventStore,
      signIn(username, password) {
        const account = authenticate(get().domain, username, password)
        if (!account) return { ok: false, error: 'The user ID or password is not recognized.' }
        setSessionAccountId(account.id)
        set({ sessionAccountId: account.id })
        return { ok: true, value: account.role }
      },
      signOut() { setSessionAccountId(undefined); set({ sessionAccountId: undefined }) },
      addDish(item, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot edit the menu.' }
        const errors = validateItem(item, get().domain)
        if (errors.length) return { ok: false, error: errors.join(' ') }
        if (get().domain.menu[item.id]) return { ok: false, error: 'That menu item already exists.' }
        emit(editBase('MENU_ITEM_SAVED', by, `menu:${item.id}`, { item }))
        return { ok: true, value: undefined }
      },
      editDish(item, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot edit the menu.' }
        if (!get().domain.menu[item.id] || get().domain.menu[item.id]?.archived) return { ok: false, error: 'This menu item is no longer available to edit.' }
        const errors = validateItem(item, get().domain)
        if (errors.length) return { ok: false, error: errors.join(' ') }
        emit(editBase('MENU_ITEM_SAVED', by, `menu:${item.id}`, { item }))
        return { ok: true, value: undefined }
      },
      setAvailability(itemId, available, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'mark-unavailable') && !authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot change item availability.' }
        emit(editBase('ITEM_AVAILABILITY_SET', by, `menu:${itemId}`, { itemId, available })); return { ok: true, value: undefined }
      },
      archiveDish(itemId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'menu-edit')) return { ok: false, error: 'This role cannot archive menu items.' }
        emit(editBase('MENU_ITEM_REMOVED', by, `menu:${itemId}`, { itemId })); return { ok: true, value: undefined }
      },
      saveTable(table, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'table-edit')) return { ok: false, error: 'This role cannot edit tables.' }
        if (!table.id.trim() || !table.name.trim()) return { ok: false, error: 'Table id and name are required.' }
        if (table.tableNumber !== undefined && (!Number.isSafeInteger(table.tableNumber) || table.tableNumber < 1)) return { ok: false, error: 'Table number must be a positive whole number.' }
        if (table.tableNumber !== undefined && isTableNumberInUse(get().domain, table.id, table.tableNumber)) return { ok: false, error: 'That table number is already in use.' }
        const qrRef = get().domain.tables[table.id]?.qrRef ?? `seat-${id()}`
        emit(editBase('TABLE_SAVED', by, `table:${table.id}`, { table: { ...table, qrRef } })); return { ok: true, value: undefined }
      },
      removeTable(tableId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'table-edit')) return { ok: false, error: 'This role cannot remove tables.' }
        if (get().domain.occupiedVisitByTable[tableId]) return { ok: false, error: 'This table is occupied and cannot be removed yet.' }
        emit(editBase('TABLE_REMOVED', by, `table:${tableId}`, { tableId })); return { ok: true, value: undefined }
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
        if (staff.tenantId !== get().domain.tenantId) return { ok: false, error: 'Staff accounts must belong to this restaurant.' }
        const errors = validateStaffSave(get().domain, staff)
        if (errors.length) return { ok: false, error: errors.join(' ') }
        emit(base('STAFF_SAVED', by, { staff })); return { ok: true, value: undefined }
      },
      removeStaff(staffId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'staff-edit')) return { ok: false, error: 'This role cannot manage staff accounts.' }
        if (!get().domain.staff[staffId]?.active || get().domain.staff[staffId]?.tenantId !== get().domain.tenantId) return { ok: false, error: 'Staff account is not active in this restaurant.' }
        if (get().domain.staff[staffId]?.role === 'Admin' && Object.values(get().domain.staff).filter(item => item.active && item.role === 'Admin').length <= 1) return { ok: false, error: 'The last active Admin cannot be removed.' }
        emit(base('STAFF_REMOVED', by, { staffId })); return { ok: true, value: undefined }
      },
      startSession(tableId, actorId) {
        const state = get().domain
        const occupiedVisitId = state.occupiedVisitByTable[tableId]
        if (occupiedVisitId) {
          const occupiedVisit = state.visits[occupiedVisitId]
          return occupiedVisit?.status === 'open' && occupiedVisit.startedBy !== 'simulator' ? occupiedVisitId : undefined
        }
        if (!state.tables[tableId] || state.tables[tableId]?.archived) return undefined
        const visitId = `visit:${id()}`
        const by = actorId ?? `guest:${visitId}`
        if (actorId && !authorized(by, 'manual-order')) return undefined
        emit(base('SESSION_STARTED', by, { tableId, visitId }))
        return visitId
      },
      placeOrder(cart, tableId, visitId) {
        const state = get().domain
        const by = actor('guest:current')
        if (!authorized(by, 'guest-order')) return { ok: false, error: 'This role cannot place guest orders.' }
        const activeVisitId = visitId ?? state.openVisitByTable[tableId]
        const visit = activeVisitId ? state.visits[activeVisitId] : undefined
        if (!visit || visit.tableId !== tableId || visit.status !== 'open' || state.occupiedVisitByTable[tableId] !== visit.id) return { ok: false, error: 'Start or select the active table visit first.' }
        const result = selectCart(state, cart)
        if (!result.canPlace) return { ok: false, error: result.blocked[0]?.reason ?? 'Add an available menu item first.' }
        const eventId = id()
        const orderId = `order:${eventId}`
        const roundId = `round:${visit.id}:${visit.roundIds.length + 1}`
        if (visit.orderIds.length) emit(base('ROUND_ADDED', by, { visitId: visit.id, roundId }))
        emit({ id: eventId, ts: Date.now(), actorId: by, type: 'ORDER_PLACED', tableId, visitId: visit.id, orderId, roundId, items: snapshotOrderLines(result, orderId, cart) })
        return { ok: true, value: orderId }
      },
      sendToKitchen(orderId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'manual-order') && !authorized(by, 'settings-edit')) return { ok: false, error: 'This role cannot send orders to the kitchen.' }
        const order = get().domain.orders[orderId]
        if (!order) return { ok: false, error: 'This order is no longer available.' }
        emit(base('SENT_TO_KITCHEN', by, { orderId })); return { ok: true, value: undefined }
      },
      markServed(orderId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'mark-served')) return { ok: false, error: 'This role cannot mark orders served.' }
        const order = get().domain.orders[orderId]
        if (!order) return { ok: false, error: 'This order is no longer available.' }
        emit(base('SERVED', by, { orderId })); return { ok: true, value: undefined }
      },
      markMealFinished(visitId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'meal-finished')) return { ok: false, error: 'This role cannot update the dining state.' }
        const state = get().domain
        const visit = state.visits[visitId]
        if (!visit || state.occupiedVisitByTable[visit.tableId] !== visit.id) return { ok: false, error: 'This visit is no longer active.' }
        const orders = visit.orderIds.map(id => state.orders[id]).filter(Boolean).filter(order => order?.items.some(item => item.status === 'active'))
        if (visit.status !== 'open' || !orders.length || orders.some(order => !order?.servedAt)) return { ok: false, error: 'All orders must be served before marking the meal finished.' }
        emit(base('MEAL_FINISHED', by, { visitId, staffId: by })); return { ok: true, value: undefined }
      },
      clearTable(tableId, visitId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'clear-table')) return { ok: false, error: 'This role cannot clear tables.' }
        const state = get().domain
        const visit = state.visits[visitId]
        if (!visit || visit.tableId !== tableId || state.occupiedVisitByTable[tableId] !== visitId) return { ok: false, error: 'This visit is no longer active.' }
        if (state.help[tableId]) return { ok: false, error: 'Attend the active request before clearing the table.' }
        const hasActiveItems = visit.orderIds.some(orderId => state.orders[orderId]?.items.some(item => item.status === 'active'))
        if (visit.status !== 'closed' && hasActiveItems) return { ok: false, error: 'The bill must be fully paid before clearing this table.' }
        emit(base('TABLE_CLEARED', by, { tableId, visitId })); return { ok: true, value: undefined }
      },
      markTicketDone(ticketId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'ticket-done')) return { ok: false, error: 'This role cannot complete kitchen tickets.' }
        const staff = get().domain.staff[by]
        const ticket = Object.values(get().domain.ticketsByStation).flat().find(item => item.id === ticketId)
        if (!ticket || (staff?.role === 'Cook' && !staff.stationIds.includes(ticket.stationId))) return { ok: false, error: 'This ticket is outside your assigned stations.' }
        emit(base('TICKET_DONE', by, { ticketId })); return { ok: true, value: undefined }
      },
      cancelOrderItem(orderId, itemId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'cancel-before-send')) return { ok: false, error: 'This role cannot cancel order items.' }
        const order = get().domain.orders[orderId]
        if (!order) return { ok: false, error: 'This order is no longer available.' }
        if (order.sentAt) return { ok: false, error: 'Items can only be cancelled before sending the order.' }
        emit(base('ORDER_ITEM_CANCELLED', by, { orderId, itemId })); return { ok: true, value: undefined }
      },
      voidOrderItem(orderId, itemId, reason, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'void-after-send')) return { ok: false, error: 'This role cannot void order items.' }
        const order = get().domain.orders[orderId]
        if (!order) return { ok: false, error: 'This order is no longer available.' }
        if (!order.sentAt) return { ok: false, error: 'Send the order before voiding an item.' }
        if (!reason.trim()) return { ok: false, error: 'A reason is required to void an item.' }
        emit(base('ORDER_ITEM_VOIDED', by, { orderId, itemId, reason })); return { ok: true, value: undefined }
      },
      placeManualOrder(cart, tableId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'manual-order')) return { ok: false, error: 'This role cannot place manual orders.' }
        const state = get().domain
        const visitId = state.openVisitByTable[tableId]
        const visit = visitId ? state.visits[visitId] : undefined
        if (!visit || visit.status !== 'open' || state.occupiedVisitByTable[tableId] !== visit.id) return { ok: false, error: 'Start a table visit before entering a manual order.' }
        const result = selectCart(state, cart)
        if (!result.canPlace) return { ok: false, error: result.blocked[0]?.reason ?? 'Add an available menu item first.' }
        const eventId = id()
        const orderId = `order:${eventId}`
        const roundId = visit.roundIds.at(-1) ?? `round:${visit.id}:1`
        emit({ id: eventId, ts: Date.now(), actorId: by, type: 'ORDER_PLACED', tableId, visitId: visit.id, orderId, roundId, items: snapshotOrderLines(result, orderId, cart) })
        return { ok: true, value: orderId }
      },
      answerHelp(tableId, atTable, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'answer-help')) return { ok: false, error: 'This role cannot answer table requests.' }
        if (!get().domain.help[tableId]) return { ok: false, error: 'There is no active request for this table.' }
        emit(base(atTable ? 'WAITER_AT_TABLE' : 'WAITER_ON_WAY', by, { tableId, staffId: by })); return { ok: true, value: undefined }
      },
      callForHelp(tableId, kind) {
        const by = `guest:${tableId}`
        const state = get().domain
        if (!authorized(by, 'guest-order')) return { ok: false, error: 'This role cannot place guest requests.' }
        if (!state.tables[tableId] || state.tables[tableId]?.archived) return { ok: false, error: 'This table is no longer active.' }
        if (state.help[tableId]) return { ok: false, error: 'A request is already active for this table.' }
        emit(base('HELP_CALLED', by, { tableId, kind }))
        return { ok: true, value: undefined }
      },
      setGuestDiners(visitId, names) {
        const state = get().domain
        const visit = state.visits[visitId]
        if (!visit || visit.status !== 'open' || state.occupiedVisitByTable[visit.tableId] !== visit.id) return { ok: false, error: 'This table visit is no longer active.' }
        if (!authorized(`guest:${visit.tableId}`, 'guest-order')) return { ok: false, error: 'Guest billing is unavailable.' }
        const normalized = names.map(name => name.trim())
        if (!normalized.length || normalized.length > 12 || normalized.some(name => !name)) return { ok: false, error: 'Enter a name for each person sharing the bill.' }
        const diners = normalized.map((name, index) => ({ id: `diner:${visit.id}:${index + 1}`, name }))
        const dinersEvent = base('DINERS_SET', `guest:${visit.tableId}`, { visitId, diners })
        emit(dinersEvent)
        emit({ ...base('SPLIT_SET', `guest:${visit.tableId}`, { visitId, shares: diners.map(diner => ({ dinerId: diner.id, weight: 1 })) }), ts: dinersEvent.ts + 1 })
        return { ok: true, value: undefined }
      },
      setGuestTip(visitId, percent) {
        const state = get().domain
        const visit = state.visits[visitId]
        if (!visit || visit.status !== 'open' || state.occupiedVisitByTable[visit.tableId] !== visit.id || !authorized(`guest:${visit.tableId}`, 'guest-order')) return { ok: false, error: 'This bill is no longer available.' }
        if (percent !== 0 && !state.settings.tipOptions.includes(percent)) return { ok: false, error: 'Choose one of the available tip options.' }
        emit(base('TIP_SET', `guest:${visit.tableId}`, { visitId, percent }))
        return { ok: true, value: undefined }
      },
      payGuestShare(visitId, dinerId, method) {
        const state = get().domain
        const visit = state.visits[visitId]
        if (!visit || visit.status !== 'open' || state.occupiedVisitByTable[visit.tableId] !== visit.id || !authorized(`guest:${visit.tableId}`, 'guest-order')) return { ok: false, error: 'This bill is no longer available.' }
        const orders = visit.orderIds.map(orderId => state.orders[orderId]).filter(Boolean).filter(order => order?.items.some(item => item.status === 'active'))
        if (!orders.length || orders.some(order => !order?.servedAt)) return { ok: false, error: 'Payment is available after all ordered food has been served.' }
        if (!state.settings.paymentMethods.includes(method)) return { ok: false, error: 'This payment method is not available.' }
        const share = selectShareAmounts(state, visit.id).find(item => item.dinerId === dinerId)
        if (!share) return { ok: false, error: 'Choose a person on this bill first.' }
        if (visit.payments.some(payment => payment.dinerId === dinerId && (payment.status === 'cash-pending' || payment.status === 'paid' && payment.amount >= share.total))) return { ok: false, error: 'This share is already paid or waiting for cash confirmation.' }
        const by = `guest:${visit.tableId}`
        if (method.toLocaleLowerCase() === 'cash') emit(base('SHARE_CASH_REQUESTED', by, { visitId, dinerId, amount: share.total }))
        else emit(base('SHARE_PAID', by, { visitId, dinerId, amount: share.total, method }))
        return { ok: true, value: undefined }
      },
      rateVisit(visitId, stars) {
        const state = get().domain
        const visit = state.visits[visitId]
        if (!visit || visit.rated !== undefined) return { ok: false, error: 'This visit has already been rated.' }
        if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { ok: false, error: 'Choose a rating from one to five stars.' }
        emit(base('RATED', `guest:${visit.tableId}`, { visitId, stars }))
        return { ok: true, value: undefined }
      },
      confirmCash(visitId, dinerId, actorId) {
        const by = actor(actorId)
        if (!authorized(by, 'confirm-cash')) return { ok: false, error: 'This role cannot confirm cash payments.' }
        const visit = get().domain.visits[visitId]
        if (!visit) return { ok: false, error: 'This visit is no longer available.' }
        if (!visit.payments.some(payment => payment.dinerId === dinerId && payment.status === 'cash-pending')) return { ok: false, error: 'There is no pending cash payment for this diner.' }
        emit(base('CASH_CONFIRMED', by, { visitId, dinerId, staffId: by })); return { ok: true, value: undefined }
      },
      resetDemo() { eventStore.clear(); set({ domain: initialState(seed) }) },
    }
  })
}

export const useDineOrbitStore = createDineOrbitStore()
