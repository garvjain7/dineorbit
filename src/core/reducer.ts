import type { Category, DomainEvent, EditableMenuItem, MenuItem, OrderLineSnapshot, RestaurantSettings, SeedData, StaffAccount, Station, Table } from './events'
import { calculateBill, tipAmount } from './money'
import { validateMenuItem, validateSettings, validateStaff } from './validation'
import { seedData } from '../data/seed'

export type Order = { id: string; orderNo: number; visitId: string; roundId: string; tableId: string; items: OrderLineSnapshot[]; createdAt: number; actorId: string; sentAt?: number; servedAt?: number }
export type Ticket = { id: string; orderId: string; visitId: string; roundId: string; tableId: string; stationId: string; itemIds: string[]; startedAt: number; doneAt?: number }
export type Visit = { id: string; tableId: string; status: 'open' | 'closed'; startedAt: number; startedBy: string; closedAt?: number; clearedAt?: number; diningFinishedAt?: number; orderIds: string[]; roundIds: string[]; diners: { id: string; name: string }[]; shares: { dinerId: string; weight: number }[]; tipPercent: number; payments: { dinerId: string; amount: number; method: string; status: 'paid' | 'cash-pending'; actorId: string; ts: number }[]; email?: string; rated?: number; ratedAt?: number; billFrozen?: { subtotal: number; serviceCharge: number; tax: number; total: number; tipPercent: number; restaurantName: string } }
export type HelpRequest = { tableId: string; kind: 'call' | 'water' | 'napkins' | 'bill'; status: 'called' | 'on-way'; staffId?: string; ts: number }
export type AppState = {
  tenantId: string
  appliedIds: Set<string>; edits: Record<string, { ts: number; id: string }>; menu: Record<string, MenuItem>; tables: Record<string, Table>; stations: Record<string, Station>; categories: Record<string, Category>
  settings: RestaurantSettings; settingsEdit?: { ts: number; id: string }; restaurantNameEdited: boolean; staff: Record<string, StaffAccount>
  visits: Record<string, Visit>; openVisitByTable: Record<string, string>; occupiedVisitByTable: Record<string, string>; orders: Record<string, Order>; ticketsByStation: Record<string, Ticket[]>
  help: Record<string, HelpRequest>; nextOrderNo: number; ambientEnabled: boolean; seed: SeedData
}

const cloneSeed = (seed: SeedData): SeedData => structuredClone(seed)
const asRecord = <T extends { id: string }, U extends { id: string }>(items: T[], add: (item: T) => U): Record<string, U> => Object.fromEntries(items.map(item => [item.id, add(item)]))
export function initialState(seed: SeedData = seedData): AppState {
  const copy = cloneSeed(seed)
  return {
    tenantId: copy.tenantId,
    appliedIds: new Set(),
    edits: {},
    menu: asRecord(copy.menu, item => ({ ...item, available: true, archived: false })),
    tables: asRecord(copy.tables, item => ({ ...item, archived: false })),
    stations: asRecord(copy.stations, item => ({ ...item, archived: false })),
    categories: asRecord(copy.settings.categories, item => ({ ...item, archived: false })),
    settings: copy.settings, restaurantNameEdited: false,
    staff: asRecord(copy.staff, item => ({ ...item, active: true })),
    visits: {}, openVisitByTable: {}, occupiedVisitByTable: {}, orders: {}, ticketsByStation: {}, help: {},
    nextOrderNo: copy.settings.orderNumberStart, ambientEnabled: copy.settings.demo.ambientEnabled, seed: copy,
  }
}

const compareVersion = (ts: number, id: string, previous: { ts: number; id: string } | undefined): boolean => !previous || ts > previous.ts || (ts === previous.ts && id > previous.id)
export function isTableNumberInUse(state: AppState, tableId: string, tableNumber: number): boolean {
  const activeTables = Object.values(state.tables).filter(table => !table.archived)
  return activeTables.some((table, index) => table.id !== tableId && (table.tableNumber ?? index + 1) === tableNumber)
}
const acceptEdit = (state: AppState, next: AppState, key: string, event: DomainEvent): boolean => {
  if (!compareVersion(event.ts, event.id, state.edits[key])) return false
  next.edits = { ...state.edits, [key]: { ts: event.ts, id: event.id } }
  return true
}
const activeLines = (orders: Order[], visitId: string): OrderLineSnapshot[] => orders.filter(order => order.visitId === visitId).flatMap(order => order.items.filter(item => item.status === 'active'))
const billForVisit = (state: AppState, visit: Visit) => calculateBill(activeLines(Object.values(state.orders), visit.id), state.settings)
const dinersForVisit = (visit: Visit) => visit.diners.length ? visit.diners : [{ id: `diner:${visit.id}`, name: '' }]
const rawShares = (visit: Visit) => visit.shares.length ? visit.shares : dinersForVisit(visit).map(diner => ({ dinerId: diner.id, weight: 1 }))
function shareAmounts(state: AppState, visit: Visit): number[] {
  const bill = visit.billFrozen?.total ?? billForVisit(state, visit).total
  const withTip = bill + tipAmount(bill, visit.billFrozen?.tipPercent ?? visit.tipPercent)
  const shares = rawShares(visit)
  const weightTotal = shares.reduce((sum, share) => sum + share.weight, 0)
  const amounts = shares.map(share => Math.floor(withTip * share.weight / weightTotal))
  amounts[0] = (amounts[0] ?? 0) + withTip - amounts.reduce((sum, amount) => sum + amount, 0)
  return amounts
}
function closeIfPaid(visit: Visit, amounts: number[], closedAt: number): Visit {
  const complete = amounts.every((amount, index) => {
    const dinerId = rawShares(visit)[index]?.dinerId
    return visit.payments.some(payment => payment.dinerId === dinerId && payment.status === 'paid' && payment.amount >= amount)
  })
  return complete ? { ...visit, status: 'closed', closedAt } : visit
}
const tableOccupied = (state: AppState, tableId: string): boolean => Boolean(state.occupiedVisitByTable[tableId])
const openTicketAtStation = (state: AppState, stationId: string): boolean => (state.ticketsByStation[stationId] ?? []).some(ticket => !ticket.doneAt)
const activeDishUsesStation = (state: AppState, stationId: string): boolean => Object.values(state.menu).some(item => !item.archived && item.stationId === stationId)
const validDish = (state: AppState, item: EditableMenuItem): boolean => validateMenuItem(item, Object.values(state.stations).filter(station => !station.archived).map(station => station.id), Object.values(state.categories).filter(category => !category.archived).map(category => category.id)).length === 0

export function reducer(state: AppState, event: DomainEvent): AppState {
  if (state.appliedIds.has(event.id)) return state
  if (event.type === 'RESET') return { ...initialState(state.seed), appliedIds: new Set([event.id]) }
  const appliedIds = new Set(state.appliedIds)
  appliedIds.add(event.id)
  const next: AppState = { ...state, appliedIds }
  switch (event.type) {
    case 'SESSION_STARTED': {
      const table = state.tables[event.tableId]
      if (!table || table.archived || tableOccupied(state, table.id)) return state
      next.visits = { ...state.visits, [event.visitId]: { id: event.visitId, tableId: table.id, status: 'open', startedAt: event.ts, startedBy: event.actorId, orderIds: [], roundIds: [], diners: [], shares: [], tipPercent: 0, payments: [] } }
      next.openVisitByTable = { ...state.openVisitByTable, [table.id]: event.visitId }
      next.occupiedVisitByTable = { ...state.occupiedVisitByTable, [table.id]: event.visitId }
      break
    }
    case 'ORDER_PLACED': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open' || visit.payments.length || visit.tableId !== event.tableId || state.occupiedVisitByTable[event.tableId] !== visit.id || !state.tables[event.tableId] || state.tables[event.tableId]?.archived) return state
      const order: Order = { id: event.orderId, orderNo: state.nextOrderNo, visitId: visit.id, roundId: event.roundId, tableId: visit.tableId, items: structuredClone(event.items), createdAt: event.ts, actorId: event.actorId }
      const ordered = [...Object.values(state.orders), order].sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
      next.orders = Object.fromEntries(ordered.map((placed, index) => [placed.id, { ...placed, orderNo: state.seed.settings.orderNumberStart + index }]))
      next.nextOrderNo = state.seed.settings.orderNumberStart + ordered.length
      next.visits = { ...state.visits, [visit.id]: { ...visit, diningFinishedAt: undefined, orderIds: [...visit.orderIds, order.id], roundIds: visit.roundIds.includes(order.roundId) ? visit.roundIds : [...visit.roundIds, order.roundId] } }
      break
    }
    case 'ORDER_ITEM_CANCELLED':
    case 'ORDER_ITEM_VOIDED': {
      const order = state.orders[event.orderId]
      if (!order || (event.type === 'ORDER_ITEM_CANCELLED' && order.sentAt) || (event.type === 'ORDER_ITEM_VOIDED' && !order.sentAt)) return state
      if (event.type === 'ORDER_ITEM_VOIDED' && !event.reason.trim()) return state
      const item = order.items.find(line => line.id === event.itemId && line.status === 'active')
      if (!item) return state
      const updated = { ...item, status: event.type === 'ORDER_ITEM_CANCELLED' ? 'cancelled' as const : 'voided' as const, ...(event.type === 'ORDER_ITEM_VOIDED' ? { voidReason: event.reason.trim() } : {}) }
      next.orders = { ...state.orders, [order.id]: { ...order, items: order.items.map(line => line.id === item.id ? updated : line) } }
      break
    }
    case 'SENT_TO_KITCHEN': {
      const order = state.orders[event.orderId]
      if (!order || order.sentAt || order.items.every(item => item.status !== 'active')) return state
      const byStation = new Map<string, string[]>()
      order.items.filter(item => item.status === 'active').forEach(item => byStation.set(item.stationId, [...(byStation.get(item.stationId) ?? []), item.id]))
      const tickets = { ...state.ticketsByStation }
      for (const [stationId, itemIds] of byStation) {
        const ticket: Ticket = { id: `auto:sent:${order.id}:${stationId}`, orderId: order.id, visitId: order.visitId, roundId: order.roundId, tableId: order.tableId, stationId, itemIds, startedAt: event.ts }
        tickets[stationId] = [...(tickets[stationId] ?? []), ticket]
      }
      next.ticketsByStation = tickets
      next.orders = { ...state.orders, [order.id]: { ...order, sentAt: event.ts } }
      break
    }
    case 'TICKET_DONE': {
      let found = false
      const tickets = { ...state.ticketsByStation }
      for (const [stationId, stationTickets] of Object.entries(tickets)) {
        const index = stationTickets.findIndex(ticket => ticket.id === event.ticketId)
        if (index >= 0 && !stationTickets[index]?.doneAt) {
          const updated = [...stationTickets]
          updated[index] = { ...updated[index]!, doneAt: event.ts }
          tickets[stationId] = updated
          found = true
          break
        }
      }
      if (!found) return state
      next.ticketsByStation = tickets
      break
    }
    case 'SERVED': {
      const order = state.orders[event.orderId]
      const tickets = Object.values(state.ticketsByStation).flat().filter(ticket => ticket.orderId === event.orderId)
      if (!order || !order.sentAt || !tickets.length || tickets.some(ticket => !ticket.doneAt)) return state
      next.orders = { ...state.orders, [order.id]: { ...order, servedAt: event.ts } }
      break
    }
    case 'ROUND_ADDED': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open' || visit.roundIds.includes(event.roundId)) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, roundIds: [...visit.roundIds, event.roundId] } }
      break
    }
    case 'HELP_CALLED':
      if (!state.tables[event.tableId] || state.tables[event.tableId]?.archived) return state
      next.help = { ...state.help, [event.tableId]: { tableId: event.tableId, kind: event.kind, status: 'called', ts: event.ts } }
      break
    case 'WAITER_ON_WAY': {
      const help = state.help[event.tableId]
      if (help?.status === 'called') next.help = { ...state.help, [event.tableId]: { ...help, status: 'on-way', staffId: event.staffId } }
      break
    }
    case 'WAITER_AT_TABLE':
      if (state.help[event.tableId]) { next.help = { ...state.help }; delete next.help[event.tableId] }
      break
    case 'MEAL_FINISHED': {
      const visit = state.visits[event.visitId]
      const orders = visit?.orderIds.map(id => state.orders[id]).filter((order): order is Order => Boolean(order && order.items.some(item => item.status === 'active'))) ?? []
      if (!visit || visit.status !== 'open' || !orders.length || orders.some(order => !order.servedAt)) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, diningFinishedAt: event.ts } }
      break
    }
    case 'TABLE_CLEARED': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.tableId !== event.tableId || state.occupiedVisitByTable[event.tableId] !== visit.id || state.help[event.tableId]) return state
      const hasActiveItems = visit.orderIds.some(orderId => state.orders[orderId]?.items.some(item => item.status === 'active'))
      if (visit.status !== 'closed' && hasActiveItems) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, status: 'closed', closedAt: visit.closedAt ?? event.ts, clearedAt: event.ts } }
      next.occupiedVisitByTable = { ...state.occupiedVisitByTable }
      delete next.occupiedVisitByTable[event.tableId]
      if (state.openVisitByTable[event.tableId] === visit.id) {
        next.openVisitByTable = { ...state.openVisitByTable }
        delete next.openVisitByTable[event.tableId]
      }
      break
    }
    case 'DINERS_SET': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open' || visit.payments.length || !event.diners.length || event.diners.some(diner => !diner.id.trim() || !diner.name.trim())) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, diners: structuredClone(event.diners), shares: [] } }
      break
    }
    case 'SPLIT_SET': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open' || visit.payments.length || !visit.diners.length || !event.shares.length || event.shares.some(share => !visit.diners.some(diner => diner.id === share.dinerId) || !Number.isInteger(share.weight) || share.weight <= 0)) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, shares: structuredClone(event.shares) } }
      break
    }
    case 'TIP_SET': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open' || visit.payments.length || event.percent !== 0 && !state.settings.tipOptions.includes(event.percent)) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, tipPercent: event.percent } }
      break
    }
    case 'SHARE_PAID':
    case 'SHARE_CASH_REQUESTED': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open') return state
      const amount = event.amount
      const method = event.type === 'SHARE_PAID' ? event.method : 'Cash'
      if (!Number.isSafeInteger(amount) || amount <= 0 || !rawShares(visit).some(share => share.dinerId === event.dinerId)) return state
      const isPayment = event.type === 'SHARE_PAID'
      const frozen = visit.billFrozen ?? (isPayment ? { ...billForVisit(state, visit), tipPercent: visit.tipPercent, restaurantName: state.settings.restaurantName } : undefined)
      const status = event.type === 'SHARE_CASH_REQUESTED' ? 'cash-pending' as const : 'paid' as const
      const payment = { dinerId: event.dinerId, amount, method, status, actorId: event.actorId, ts: event.ts }
      const updated = { ...visit, ...(frozen ? { billFrozen: frozen } : {}), payments: [...visit.payments, payment] }
      const closed = closeIfPaid(updated, shareAmounts(next, updated), event.ts)
      next.visits = { ...state.visits, [visit.id]: closed }
      if (closed.status === 'closed') { next.openVisitByTable = { ...state.openVisitByTable }; delete next.openVisitByTable[visit.tableId] }
      break
    }
    case 'CASH_CONFIRMED': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.status !== 'open') return state
      const pending = visit.payments.find(payment => payment.dinerId === event.dinerId && payment.status === 'cash-pending')
      if (!pending) return state
      const frozen = visit.billFrozen ?? { ...billForVisit(state, visit), tipPercent: visit.tipPercent, restaurantName: state.settings.restaurantName }
      const updated = { ...visit, billFrozen: frozen, payments: visit.payments.map(payment => payment === pending ? { ...payment, status: 'paid' as const, actorId: event.actorId, ts: event.ts } : payment) }
      const closed = closeIfPaid(updated, shareAmounts(state, updated), event.ts)
      next.visits = { ...state.visits, [visit.id]: closed }
      if (closed.status === 'closed') { next.openVisitByTable = { ...state.openVisitByTable }; delete next.openVisitByTable[visit.tableId] }
      break
    }
    case 'RECEIPT_EMAIL_SET': {
      const visit = state.visits[event.visitId]
      if (!visit || !/^\S+@\S+\.\S+$/.test(event.email)) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, email: event.email } }
      break
    }
    case 'RATED': {
      const visit = state.visits[event.visitId]
      if (!visit || visit.rated !== undefined || !Number.isInteger(event.stars) || event.stars < 1 || event.stars > 5) return state
      next.visits = { ...state.visits, [visit.id]: { ...visit, rated: event.stars, ratedAt: event.ts } }
      break
    }
    case 'MENU_ITEM_SAVED': {
      if (!acceptEdit(state, next, `menu:${event.item.id}`, event)) return state
      const current = state.menu[event.item.id]
      if (!validDish(state, event.item) || current?.archived) return state
      next.menu = { ...state.menu, [event.item.id]: { ...event.item, available: current?.available ?? true, archived: false } }
      break
    }
    case 'MENU_ITEM_REMOVED': {
      if (!acceptEdit(state, next, `menu:${event.itemId}`, event)) return state
      const item = state.menu[event.itemId]
      if (!item || item.archived) return state
      next.menu = { ...state.menu, [item.id]: { ...item, available: false, archived: true } }
      break
    }
    case 'ITEM_AVAILABILITY_SET': {
      if (!acceptEdit(state, next, `menu:${event.itemId}`, event)) return state
      const item = state.menu[event.itemId]
      if (!item || item.archived) return state
      next.menu = { ...state.menu, [item.id]: { ...item, available: event.available } }
      break
    }
    case 'TABLE_SAVED': {
      if (!acceptEdit(state, next, `table:${event.table.id}`, event)) return state
      if (!event.table.id.trim() || !event.table.name.trim() || state.tables[event.table.id]?.archived) return state
      if (event.table.tableNumber !== undefined && (!Number.isSafeInteger(event.table.tableNumber) || event.table.tableNumber < 1)) return state
      if (event.table.tableNumber !== undefined && isTableNumberInUse(state, event.table.id, event.table.tableNumber)) return state
      next.tables = { ...state.tables, [event.table.id]: { ...event.table, archived: false } }
      break
    }
    case 'TABLE_REMOVED': {
      if (!acceptEdit(state, next, `table:${event.tableId}`, event)) return state
      const table = state.tables[event.tableId]
      if (!table || tableOccupied(state, table.id)) return state
      next.tables = { ...state.tables, [table.id]: { ...table, archived: true } }
      break
    }
    case 'STATION_SAVED': {
      if (!acceptEdit(state, next, `station:${event.station.id}`, event)) return state
      if (!event.station.id.trim() || !event.station.name.trim() || state.stations[event.station.id]?.archived) return state
      next.stations = { ...state.stations, [event.station.id]: { ...event.station, archived: false } }
      break
    }
    case 'STATION_REMOVED': {
      if (!acceptEdit(state, next, `station:${event.stationId}`, event)) return state
      const station = state.stations[event.stationId]
      if (!station || activeDishUsesStation(state, station.id) || openTicketAtStation(state, station.id)) return state
      next.stations = { ...state.stations, [station.id]: { ...station, archived: true } }
      break
    }
    case 'SETTINGS_SAVED':
      if (!acceptEdit(state, next, 'settings', event)) return state
      if (validateSettings(event.settings).length) return state
      next.settings = structuredClone(event.settings)
      next.categories = asRecord(event.settings.categories, item => ({ ...item, archived: false }))
      next.settingsEdit = { ts: event.ts, id: event.id }
      next.restaurantNameEdited = true
      break
    case 'RESTAURANT_RENAMED':
      if (!acceptEdit(state, next, 'settings', event)) return state
      if (!event.name.trim()) return state
      next.settings = { ...state.settings, restaurantName: event.name.trim() }
      next.restaurantNameEdited = true
      break
    case 'STAFF_SAVED': {
      if (!acceptEdit(state, next, `staff:${event.staff.id}`, event)) return state
      if (validateStaff(event.staff).length) return state
      const current = state.staff[event.staff.id]
      if (event.staff.tenantId !== state.tenantId) return state
      if (Object.values(state.staff).some(person => person.id !== event.staff.id && person.tenantId === state.tenantId && person.active && person.username.toLocaleLowerCase() === event.staff.username.toLocaleLowerCase())) return state
      const removingLastAdmin = current?.active && current.role === 'Admin' && event.staff.role !== 'Admin' && Object.values(state.staff).filter(person => person.tenantId === state.tenantId && person.active && person.role === 'Admin').length <= 1
      if (removingLastAdmin) return state
      next.staff = { ...state.staff, [event.staff.id]: { ...event.staff, active: true } }
      break
    }
    case 'STAFF_REMOVED': {
      if (!acceptEdit(state, next, `staff:${event.staffId}`, event)) return state
      const person = state.staff[event.staffId]
      if (!person?.active || person.tenantId !== state.tenantId) return state
      if (person.role === 'Admin' && Object.values(state.staff).filter(candidate => candidate.tenantId === state.tenantId && candidate.active && candidate.role === 'Admin').length <= 1) return state
      next.staff = { ...state.staff, [person.id]: { ...person, active: false } }
      break
    }
  }
  return next
}

export function replay(events: DomainEvent[], seed: SeedData): AppState {
  return [...events].sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id)).reduce(reducer, initialState(seed))
}
