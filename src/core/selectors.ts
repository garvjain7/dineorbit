import type { AppState, Order, Ticket, Visit } from './reducer'
import type { DomainEvent, Role } from './events'
import { calculateBill, tipAmount } from './money'

export type TableState = 'FREE' | 'ORDERING' | 'COOKING' | 'EATING' | 'BILL' | 'HELP'
export type KitchenColumn = { id: string; name: string; archived: boolean; tickets: Ticket[] }

export function createMemoSelector<T>(select: (state: AppState) => T): (state: AppState) => T {
  let previous: AppState | undefined
  let value: T
  return state => {
    if (state !== previous) { previous = state; value = select(state) }
    return value!
  }
}

export const selectMenuItems = createMemoSelector(state => Object.values(state.menu).filter(item => !item.archived))
export const selectActiveTables = createMemoSelector(state => Object.values(state.tables).filter(table => !table.archived))
export const selectActiveStations = createMemoSelector(state => Object.values(state.stations).filter(station => !station.archived))
export const selectDefaultTable = createMemoSelector(state => selectActiveTables(state)[0])
export const selectCategories = createMemoSelector(state => state.settings.categories.filter(category => !state.categories[category.id]?.archived))
export const selectActiveStaff = createMemoSelector(state => Object.values(state.staff).filter(staff => staff.active))
export const selectRestaurantName = (state: AppState, queryName?: string): string => state.restaurantNameEdited ? state.settings.restaurantName : queryName?.trim() || state.settings.restaurantName
export const selectOrder = (state: AppState, orderId: string): Order | undefined => state.orders[orderId]
export const selectVisit = (state: AppState, visitId: string): Visit | undefined => state.visits[visitId]
export const selectVisitForTable = (state: AppState, tableId: string): Visit | undefined => {
  const visitId = state.openVisitByTable[tableId]
  return visitId ? state.visits[visitId] : undefined
}
export const ticketsByStation = (state: AppState): Record<string, Ticket[]> => state.ticketsByStation

export function selectKitchenColumns(state: AppState): KitchenColumn[] {
  const ids = new Set([...Object.keys(state.stations), ...Object.keys(state.ticketsByStation)])
  return [...ids].map(id => ({ id, name: state.stations[id]?.name ?? id, archived: state.stations[id]?.archived ?? true, tickets: state.ticketsByStation[id] ?? [] }))
}

export function selectTableState(tableId: string, state: AppState): TableState {
  if (state.help[tableId] && state.help[tableId]?.kind !== 'bill') return 'HELP'
  const visit = selectVisitForTable(state, tableId)
  if (!visit) return 'FREE'
  if (state.help[tableId]?.kind === 'bill' || visit.payments.length) return 'BILL'
  const orders = visit.orderIds.map(id => state.orders[id]).filter((order): order is Order => Boolean(order))
  if (orders.some(order => order.sentAt && !order.servedAt)) {
    const tickets = Object.values(state.ticketsByStation).flat().filter(ticket => orders.some(order => order.id === ticket.orderId))
    if (tickets.some(ticket => !ticket.doneAt)) return 'COOKING'
  }
  if (orders.some(order => order.servedAt)) return 'EATING'
  return 'ORDERING'
}

export function selectVisitBill(state: AppState, visitId: string) {
  const visit = state.visits[visitId]
  if (!visit) return undefined
  if (visit.billFrozen) return visit.billFrozen
  const items = visit.orderIds.flatMap(id => state.orders[id]?.items ?? []).filter(item => item.status === 'active')
  const base = calculateBill(items, state.settings)
  return { ...base, tipPercent: visit.tipPercent, restaurantName: state.settings.restaurantName }
}

export function selectShareAmounts(state: AppState, visitId: string): { dinerId: string; bill: number; tip: number; total: number }[] {
  const visit = state.visits[visitId]
  const bill = selectVisitBill(state, visitId)
  if (!visit || !bill) return []
  const shares = visit.shares.length ? visit.shares : visit.diners.map(diner => ({ dinerId: diner.id, weight: 1 }))
  const totalBase = bill.total + tipAmount(bill.total, bill.tipPercent)
  const weights = shares.map(share => share.weight)
  const baseShares = splitWeighted(totalBase, weights)
  const billShares = splitWeighted(bill.total, weights)
  const tipShares = splitWeighted(tipAmount(bill.total, bill.tipPercent), weights)
  return shares.map((share, index) => ({ dinerId: share.dinerId, bill: billShares[index] ?? 0, tip: tipShares[index] ?? 0, total: baseShares[index] ?? 0 }))
}

function splitWeighted(total: number, weights: number[]): number[] {
  if (!weights.length) return []
  const denominator = weights.reduce((sum, weight) => sum + weight, 0)
  const result = weights.map(weight => Math.floor(total * weight / denominator))
  result[0] = (result[0] ?? 0) + total - result.reduce((sum, value) => sum + value, 0)
  return result
}

export function selectOrderReady(state: AppState, orderId: string): boolean {
  const tickets = Object.values(state.ticketsByStation).flat().filter(ticket => ticket.orderId === orderId)
  return tickets.length > 0 && tickets.every(ticket => Boolean(ticket.doneAt))
}

export function selectRoundReady(state: AppState, visitId: string, roundId: string): boolean {
  const orders = Object.values(state.orders).filter(order => order.visitId === visitId && order.roundId === roundId)
  const tickets = Object.values(state.ticketsByStation).flat().filter(ticket => ticket.visitId === visitId && ticket.roundId === roundId)
  return orders.length > 0 && tickets.length > 0 && tickets.every(ticket => Boolean(ticket.doneAt))
}

export function selectRoundEtaMinutes(state: AppState, visitId: string, roundId: string): number {
  const orders = Object.values(state.orders).filter(order => order.visitId === visitId && order.roundId === roundId)
  const stationMinutes = new Map<string, number>()
  for (const order of orders) for (const item of order.items) if (item.status === 'active') stationMinutes.set(item.stationId, (stationMinutes.get(item.stationId) ?? 0) + item.prepMinutes * item.quantity)
  return Math.max(0, ...stationMinutes.values())
}

export function selectRewardsBalance(state: AppState, dinerId: string): number {
  const rewards = state.settings.rewards
  if (!rewards.enabled) return 0
  const paidVisits = Object.values(state.visits).filter(visit => visit.diners.some(diner => diner.id === dinerId) && visit.status === 'closed')
  const spend = paidVisits.reduce((sum, visit) => sum + (visit.billFrozen?.subtotal ?? 0), 0)
  return rewards.startBalance + Math.floor(spend / rewards.earnEvery)
}

export function roleCan(role: Role, path: string): boolean {
  const routes: Record<Role, string[]> = {
    Guest: ['/t/'], Admin: ['/staff', '/kitchen', '/manager', '/login'], Manager: ['/manager', '/manager/menu', '/manager/tables', '/manager/stations', '/staff/floor', '/kitchen'],
    Waiter: ['/staff', '/staff/floor'], Cook: ['/kitchen'],
  }
  return (routes[role] ?? []).some(route => path === route || (route.endsWith('/') ? path.startsWith(route) : path.startsWith(`${route}/`)))
}

export function selectTableGrid(state: AppState): { tableId: string; name: string; state: TableState }[] {
  return selectActiveTables(state).map(table => ({ tableId: table.id, name: table.name, state: selectTableState(table.id, state) }))
}

export function eventActorName(state: AppState, event: DomainEvent): string {
  return state.staff[event.actorId]?.name ?? event.actorId
}
