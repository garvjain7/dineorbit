import type { AppState, Order, Ticket, Visit } from './reducer'
import type { DomainEvent, Role } from './events'
import { calculateBill, tipAmount } from './money'
import { selectCart, selectDishSheet, selectGuestMenu, type CartLine, type CartResult } from './menu'

export type TableState = 'FREE' | 'OCCUPIED' | 'ORDERING' | 'WAITING' | 'COOKING' | 'READY' | 'EATING' | 'SITTING' | 'BILL' | 'PAID' | 'HELP'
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
export const selectTableNumber = (state: AppState, tableId: string | undefined): number | undefined => {
  if (!tableId) return undefined
  const tables = selectActiveTables(state)
  const index = tables.findIndex(table => table.id === tableId)
  if (index < 0) return undefined
  return tables[index]?.tableNumber ?? index + 1
}
export const selectTableByNumber = (state: AppState, tableNumber: number | undefined) => {
  if (!tableNumber || !Number.isInteger(tableNumber) || tableNumber < 1) return undefined
  const tables = selectActiveTables(state)
  return tables.find(table => table.tableNumber === tableNumber) ?? (tables[tableNumber - 1]?.tableNumber === undefined ? tables[tableNumber - 1] : undefined)
}
export const selectActiveStations = createMemoSelector(state => Object.values(state.stations).filter(station => !station.archived))
export const selectDefaultTable = createMemoSelector(state => selectActiveTables(state)[0])
export const selectFirstQrRef = (state: AppState): string | undefined => selectDefaultTable(state)?.qrRef
export const selectCategories = createMemoSelector(state => state.settings.categories.filter(category => !state.categories[category.id]?.archived))
export const selectActiveStaff = createMemoSelector(state => Object.values(state.staff).filter(staff => staff.active && staff.tenantId === state.tenantId))
export const selectLoginAccounts = createMemoSelector(state => Object.values(state.staff).filter(staff => staff.active && staff.tenantId === state.tenantId).map(({ username, password, role, name }) => ({ username, password, role, name })))
export const selectStaffById = (state: AppState, staffId: string | undefined) => { const staff = staffId ? state.staff[staffId] : undefined; return staff?.tenantId === state.tenantId ? staff : undefined }
export const selectStaffDirectory = createMemoSelector(state => Object.values(state.staff).filter(staff => staff.active && staff.tenantId === state.tenantId).map(staff => ({ name: staff.name, role: staff.role })))
export const selectWorkspaceIdentity = (state: AppState, staffId: string | undefined) => {
  const staff = selectStaffById(state, staffId)
  return staff?.active ? { name: staff.name, role: staff.role, restaurantName: state.settings.restaurantName, currency: state.settings.currency } : undefined
}
export const selectTablesForStaff = (state: AppState, staffId: string | undefined) => {
  const staff = selectStaffById(state, staffId)
  const tables = selectActiveTables(state)
  if (!staff || staff.role === 'Admin' || staff.role === 'Manager') return staff ? tables : []
  if (staff.role !== 'Waiter') return []
  return tables
}
export const selectOrdersForStaff = (state: AppState, staffId: string | undefined) => {
  const staff = selectStaffById(state, staffId)
  if (!staff?.active || !['Admin', 'Manager', 'Waiter'].includes(staff.role)) return []
  return Object.values(state.orders)
}
export const selectTicketsForStaff = (state: AppState, staffId: string | undefined) => {
  const staff = selectStaffById(state, staffId)
  if (!staff?.active || !['Admin', 'Cook'].includes(staff.role)) return []
  const allowedStations = staff.role === 'Admin' ? undefined : new Set(staff.stationIds)
  return Object.entries(state.ticketsByStation).flatMap(([stationId, tickets]) => !allowedStations || allowedStations.has(stationId) ? tickets.map(ticket => ({ ticket, stationId })) : [])
}
function formatElapsed(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
function formatWaitAge(ms: number): string {
  const seconds = Math.floor(Math.max(0, ms) / 1000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
}
const helpKindLabel = (kind: 'call' | 'water' | 'napkins' | 'bill') => kind === 'call' ? 'Waiter requested' : kind === 'bill' ? 'Bill requested' : `${kind[0]!.toUpperCase()}${kind.slice(1)} requested`
export const selectFloorForStaff = (state: AppState, staffId: string | undefined, now = Date.now()) => selectTablesForStaff(state, staffId).map(table => {
  const help = state.help[table.id]
  const visit = selectVisitForTable(state, table.id)
  const lastClearedAt = visit ? undefined : Object.values(state.visits).filter(candidate => candidate.tableId === table.id && candidate.clearedAt !== undefined).reduce<number | undefined>((latest, candidate) => Math.max(latest ?? 0, candidate.clearedAt ?? 0), undefined)
  const orders = visit?.orderIds.map(id => state.orders[id]).filter((order): order is Order => Boolean(order)) ?? []
  const phase = selectTablePhase(table.id, state)
  const status = help ? 'HELP' as const : phase
  const occupiedSince = visit?.startedAt
  const phaseSince = visit ? phase === 'PAID' ? visit.closedAt : phase === 'BILL' ? visit.payments[0]?.ts ?? help?.ts : phase === 'SITTING' ? visit.diningFinishedAt : phase === 'EATING' ? Math.max(0, ...orders.map(order => order.servedAt ?? 0)) : phase === 'READY' ? Math.max(0, ...orders.filter(order => order.sentAt && !order.servedAt).flatMap(order => Object.values(state.ticketsByStation).flat().filter(ticket => ticket.orderId === order.id).map(ticket => ticket.doneAt ?? 0))) : phase === 'COOKING' ? Math.min(...orders.filter(order => order.sentAt && !order.servedAt && !selectOrderReady(state, order.id)).map(order => order.sentAt ?? now)) : phase === 'WAITING' ? Math.min(...orders.filter(order => !order.sentAt && order.items.some(item => item.status === 'active')).map(order => order.createdAt)) : visit.startedAt : lastClearedAt
  const helpView = help ? {
    ...help,
    kindLabel: helpKindLabel(help.kind),
    elapsedLabel: formatWaitAge(now - help.ts),
    assigneeName: help.staffId ? state.staff[help.staffId]?.name : undefined,
  } : undefined
  const readyOrders = orders.filter(order => order.sentAt && !order.servedAt && selectOrderReady(state, order.id))
  const cookingOrders = orders.filter(order => order.sentAt && !order.servedAt && !selectOrderReady(state, order.id))
  const detail = phase === 'FREE' ? 'Available' : phase === 'OCCUPIED' ? 'Occupied · no order placed yet' : phase === 'ORDERING' ? 'Guest menu open · no order placed yet' : phase === 'WAITING' ? 'Order placed · waiting to be sent to the kitchen' : phase === 'COOKING' ? cookingOrders.length && readyOrders.length ? 'Some items are ready; kitchen is still preparing' : 'Kitchen is preparing the order' : phase === 'READY' ? 'All kitchen tickets are ready to serve' : phase === 'EATING' ? 'Food served · guests are dining' : phase === 'SITTING' ? 'Meal finished · guests are still seated' : phase === 'BILL' ? help?.kind === 'bill' ? 'Bill requested' : 'Payment in progress' : phase === 'PAID' ? 'Paid · waiting for table clearance' : 'Available'
  const canClear = Boolean(visit && !help && ['PAID', 'OCCUPIED', 'ORDERING'].includes(phase))
  const clearBlockedReason = !visit ? undefined
    : help ? 'Attend the active table request before clearing this table.'
      : phase === 'SITTING' ? 'The meal is finished, but the bill is still open. Request the bill and record all payments before clearing.'
        : phase === 'BILL' ? 'Complete every guest payment before clearing this table.'
          : phase === 'WAITING' ? 'This order has not been sent to the kitchen. Send it or resolve the order before clearing.'
            : phase === 'COOKING' ? 'Wait for the kitchen to finish, then serve the order before closing the bill.'
              : phase === 'READY' ? 'Serve the ready order, then request and complete the bill before clearing.'
                : phase === 'EATING' ? 'Mark the meal finished, then request and complete the bill before clearing.'
                  : undefined
  return {
    table,
    status,
    phase,
    visitId: visit?.id,
    canClear,
    clearBlockedReason,
    detail,
    stateAgeLabel: phaseSince === undefined ? undefined : formatWaitAge(now - phaseSince),
    occupancyAgeLabel: occupiedSince === undefined ? undefined : formatWaitAge(now - occupiedSince),
    help: helpView,
    orders: orders.map(order => ({
      orderNumber: order.orderNo,
      statusLabel: order.servedAt ? 'Served' : !order.sentAt ? 'New' : selectOrderReady(state, order.id) ? 'Ready to serve' : (() => { const tickets = Object.values(state.ticketsByStation).flat().filter(ticket => ticket.orderId === order.id); const ready = tickets.filter(ticket => ticket.doneAt).length; return ready ? `${ready} of ${tickets.length} stations ready` : 'Cooking' })(),
      itemCount: order.items.filter(item => item.status === 'active').reduce((sum, item) => sum + item.quantity, 0),
      items: order.items.filter(item => item.status === 'active').map(item => `${item.quantity} × ${item.name}`),
    })),
  }
})
export const selectFloorMapForStaff = (state: AppState, staffId: string | undefined, now = Date.now()) => {
  const tables = selectFloorForStaff(state, staffId, now)
  const columns = 4
  const rowHeight = 118
  const rows = Math.ceil(tables.length / columns)
  const priority = (status: TableState) => status === 'HELP' ? 0 : status === 'BILL' ? 1 : status === 'READY' ? 2 : 3
  const defaultTableId = [...tables].sort((a, b) => priority(a.status) - priority(b.status))[0]?.table.id
  return {
    width: 480,
    height: Math.max(132, 14 + rows * rowHeight),
    defaultTableId,
    helpQueue: tables.filter(entry => entry.help),
    tables: tables.map((entry, index) => ({
      ...entry,
      x: 60 + (index % columns) * 120,
      y: 72 + Math.floor(index / columns) * rowHeight,
    })),
  }
}
export const selectOrdersForStaffView = (state: AppState, staffId: string | undefined) => selectOrdersForStaff(state, staffId).map(order => {
  const visit = state.visits[order.visitId]
  const bill = selectVisitBill(state, order.visitId)
  return {
    key: order.id,
    orderNumber: order.orderNo,
    tableName: state.tables[order.tableId]?.name ?? '',
    guests: visit?.diners.length || 1,
    total: bill?.total ?? 0,
    currency: state.settings.currency,
    items: order.items.filter(item => item.status === 'active').map(item => `${item.quantity} × ${item.name}`),
    sent: Boolean(order.sentAt),
    served: Boolean(order.servedAt),
    ready: selectOrderReady(state, order.id),
  }
})
export const selectWaiterDesk = (state: AppState, staffId: string | undefined, now = Date.now()) => {
  const staff = selectStaffById(state, staffId)
  if (!staff?.active || staff.role !== 'Waiter') return { tables: [], orders: [], urgentOrders: [], cookingOrders: [], servedOrders: [], visits: [], pendingCash: [], helpQueue: [], hasUrgentActions: false, menu: [], currency: state.settings.currency }
  const orders = selectOrdersForStaff(state, staffId).map(order => {
    const visit = state.visits[order.visitId]
    const bill = selectVisitBill(state, order.visitId)
    const ready = selectOrderReady(state, order.id)
    const sent = Boolean(order.sentAt)
    const served = Boolean(order.servedAt)
    return {
      id: order.id, tableId: order.tableId, tableName: state.tables[order.tableId]?.name ?? '', orderNumber: order.orderNo,
      visitId: order.visitId, sent, served, ready, createdAt: order.createdAt,
      elapsedLabel: formatWaitAge(now - (order.sentAt ?? order.createdAt)),
      statusLabel: served ? 'Served' : ready ? 'Ready to serve' : sent ? 'Cooking' : 'New',
      hasActiveItems: order.items.some(item => item.status === 'active'),
      items: order.items.map(item => ({ ...item, lineTotal: item.price * item.quantity, canCancel: !sent && item.status === 'active', canVoid: sent && item.status === 'active' })),
      activeItemCount: order.items.filter(item => item.status === 'active').reduce((sum, item) => sum + item.quantity, 0),
      activeItemSummary: order.items.filter(item => item.status === 'active').map(item => `${item.quantity} × ${item.name}`).join(', '),
      total: bill?.total ?? 0, guests: visit?.diners.length || 1,
    }
  })
  const visits = Object.values(state.visits).filter(visit => visit.status === 'open').map(visit => ({
    id: visit.id, tableId: visit.tableId, tableName: state.tables[visit.tableId]?.name ?? '',
    diners: visit.diners,
    pendingCash: visit.payments.filter(payment => payment.status === 'cash-pending').map(payment => ({
      dinerId: payment.dinerId, dinerName: visit.diners.find(diner => diner.id === payment.dinerId)?.name || 'Guest', amount: payment.amount,
    })),
  }))
  const urgentOrders = orders.filter(order => (!order.sent && order.hasActiveItems) || (order.ready && !order.served))
    .sort((a, b) => Number(a.ready) - Number(b.ready) || a.createdAt - b.createdAt)
  const cookingOrders = orders.filter(order => order.sent && !order.ready && !order.served)
  const servedOrders = orders.filter(order => order.served)
  const pendingCash = visits.flatMap(visit => visit.pendingCash.map(payment => ({ ...payment, visitId: visit.id, tableName: visit.tableName })))
  const tables = selectFloorForStaff(state, staffId, now)
  const helpQueue = tables.filter(entry => entry.help)
  return {
    tables, orders, urgentOrders, cookingOrders, servedOrders, visits, pendingCash, helpQueue,
    hasUrgentActions: urgentOrders.length > 0 || pendingCash.length > 0 || helpQueue.length > 0,
    menu: selectGuestMenu(state), currency: state.settings.currency,
  }
}
export const selectManagerSummary = (state: AppState, staffId: string | undefined) => {
  const orders = selectOrdersForStaff(state, staffId)
  const floor = selectFloorForStaff(state, staffId)
  const sales = Object.values(state.visits).reduce((sum, visit) => sum + (visit.billFrozen?.total ?? (visit.status === 'open' ? selectVisitBill(state, visit.id)?.total ?? 0 : 0)), 0)
  const ratings = Object.values(state.visits).filter(visit => visit.rated !== undefined).map(visit => ({ tableName: state.tables[visit.tableId]?.name ?? '', stars: visit.rated!, ratedAt: visit.ratedAt ?? visit.closedAt ?? visit.diningFinishedAt ?? visit.startedAt }))
    .sort((left, right) => right.ratedAt - left.ratedAt)
  return { orders: orders.length, sales, currency: state.settings.currency, floor: floor.map(({ table, status }) => ({ key: table.id, name: table.name, status })), ratings }
}

function localDayBounds(now: number): [number, number] {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return [start.getTime(), end.getTime()]
}

export function selectManagerDashboard(state: AppState, staffId: string | undefined, now = Date.now()) {
  const [dayStart, nextDay] = localDayBounds(now)
  const inToday = (ts: number) => ts >= dayStart && ts < nextDay
  const ordersToday = selectOrdersForStaff(state, staffId).filter(order => inToday(order.createdAt))
  const paidToday = Object.values(state.visits).flatMap(visit => visit.payments).filter(payment => payment.status === 'paid' && inToday(payment.ts))
  const itemTotals = new Map<string, { name: string; quantity: number }>()
  for (const order of ordersToday) for (const item of order.items) {
    if (item.status !== 'active') continue
    const current = itemTotals.get(item.itemId)
    itemTotals.set(item.itemId, { name: item.name, quantity: (current?.quantity ?? 0) + item.quantity })
  }
  const tickets = Object.values(state.ticketsByStation).flat()
  let warningTickets = 0
  let lateTickets = 0
  for (const ticket of tickets) {
    if (ticket.doneAt) continue
    const ticketOrder = state.orders[ticket.orderId]
    if (!ticketOrder || !ticket.itemIds.some(id => ticketOrder.items.some(item => item.id === id && item.status === 'active'))) continue
    const elapsed = Math.max(0, now - ticket.startedAt) * state.settings.demo.speed / 60_000
    if (elapsed >= state.settings.kitchen.lateMin) lateTickets += 1
    else if (elapsed >= state.settings.kitchen.warnMin) warningTickets += 1
  }
  const completedToday = tickets.filter(ticket => {
    const order = state.orders[ticket.orderId]
    return ticket.doneAt !== undefined && inToday(ticket.doneAt) && Boolean(order && ticket.itemIds.some(id => order.items.some(item => item.id === id && item.status === 'active')))
  })
  const ratings = Object.values(state.visits).filter(visit => visit.rated !== undefined && inToday(visit.ratedAt ?? visit.closedAt ?? visit.diningFinishedAt ?? visit.startedAt))
  return {
    todaySales: paidToday.reduce((sum, payment) => sum + payment.amount, 0),
    todayOrderCount: ordersToday.length,
    warningTickets,
    lateTickets,
    topDishes: [...itemTotals.entries()].map(([id, dish]) => ({ id, ...dish })).sort((left, right) => right.quantity - left.quantity || left.name.localeCompare(right.name)).slice(0, 3),
    averagePrepMinutes: completedToday.length ? completedToday.reduce((sum, ticket) => sum + ((ticket.doneAt! - ticket.startedAt) / 60_000), 0) / completedToday.length * state.settings.demo.speed : undefined,
    averageRating: ratings.length ? ratings.reduce((sum, visit) => sum + visit.rated!, 0) / ratings.length : undefined,
    ratingCount: ratings.length,
    currency: state.settings.currency,
  }
}

export function selectManagerTables(state: AppState) {
  return Object.values(state.tables).sort((left, right) => {
    const leftNumber = selectTableNumber(state, left.id) ?? Number.MAX_SAFE_INTEGER
    const rightNumber = selectTableNumber(state, right.id) ?? Number.MAX_SAFE_INTEGER
    return leftNumber - rightNumber || left.name.localeCompare(right.name)
  })
}
export type KitchenTicketSort = 'pending-first' | 'oldest-first' | 'newest-first'
export const selectKitchenForStaff = (state: AppState, staffId: string | undefined, now = Date.now(), query = '', sort: KitchenTicketSort = 'pending-first') => {
  const scopedTickets = selectTicketsForStaff(state, staffId)
  const stationIds = new Set(scopedTickets.map(entry => entry.stationId))
  const staff = selectStaffById(state, staffId)
  if (staff?.role === 'Admin') for (const id of Object.keys(state.stations)) stationIds.add(id)
  if (staff?.role === 'Cook') for (const id of staff.stationIds) if (state.stations[id]) stationIds.add(id)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  return [...stationIds].map(id => {
    const stationTickets = scopedTickets.filter(entry => entry.stationId === id).map(({ ticket }) => {
    const order = state.orders[ticket.orderId]
    const elapsedMs = (ticket.doneAt ?? now) - ticket.startedAt
    const done = Boolean(ticket.doneAt)
    const late = !done && elapsedMs * state.settings.demo.speed >= state.settings.kitchen.lateMin * 60_000
    const warning = !done && !late && elapsedMs * state.settings.demo.speed >= state.settings.kitchen.warnMin * 60_000
    return {
      key: ticket.id, tableName: state.tables[ticket.tableId]?.name ?? '', orderNumber: order?.orderNo, startedAt: ticket.startedAt, doneAt: ticket.doneAt,
      done, elapsedLabel: formatElapsed(elapsedMs), instructions: [...new Set(ticket.itemIds.map(id => order?.items.find(item => item.id === id)?.instructions?.trim()).filter((value): value is string => Boolean(value)))].join(' · '), urgency: done ? 'ready' as const : late ? 'late' as const : warning ? 'warning' as const : 'normal' as const,
      urgencyLabel: done ? 'Ready' : late ? 'Running late' : warning ? 'Needs attention' : 'In preparation',
      items: ticket.itemIds.map(itemId => order?.items.find(item => item.id === itemId && item.status === 'active')).filter((item): item is NonNullable<typeof item> => Boolean(item)).map(item => ({ id: item.id, itemId: item.itemId, label: `${item.quantity} × ${item.name}`, instructions: item.instructions, available: Boolean(state.menu[item.itemId]?.available) })),
    }
    }).filter(ticket => ticket.items.length > 0)
    const matches = stationTickets.filter(ticket => !normalizedQuery || `${state.stations[id]?.name ?? ''} ${ticket.tableName} ${ticket.orderNumber ?? ''} ${ticket.instructions} ${ticket.items.map(item => `${item.label} ${item.instructions ?? ''}`).join(' ')}`.toLocaleLowerCase().includes(normalizedQuery))
    const active = matches.filter(ticket => !ticket.done).sort((a, b) => {
      if (sort === 'oldest-first') return a.startedAt - b.startedAt
      if (sort === 'newest-first') return b.startedAt - a.startedAt
      const rank = (urgency: string) => urgency === 'late' ? 0 : urgency === 'warning' ? 1 : 2
      return rank(a.urgency) - rank(b.urgency) || a.startedAt - b.startedAt
    })
    const readyTickets = matches.filter(ticket => ticket.done).sort((a, b) => (a.doneAt ?? 0) - (b.doneAt ?? 0))
    return { id, name: state.stations[id]?.name ?? '', archived: state.stations[id]?.archived ?? true, tickets: active, readyTickets, activeCount: active.length, readyCount: readyTickets.length, totalMatchCount: matches.length }
  })
}
export type GuestMenuView = {
  table?: { id: string; name: string; tableNumber?: number }
  restaurantName: string
  currency: AppState['settings']['currency']
  categories: AppState['settings']['categories']
  items: ReturnType<typeof selectGuestMenu>
  cart: CartResult
}
export function selectGuestMenuView(state: AppState, tableRef: string | undefined, queryName: string | undefined, categoryId: string | undefined, query: string, cartLines: CartLine[]): GuestMenuView {
  const activeTables = selectActiveTables(state)
  const table = tableRef ? activeTables.find(candidate => candidate.qrRef === tableRef || candidate.name === tableRef) : selectDefaultTable(state)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const categories = selectCategories(state)
  const items = selectGuestMenu(state).filter(item => (!categoryId || categoryId === 'all' || item.categoryId === categoryId) && (!normalizedQuery || `${item.name} ${item.description ?? ''} ${categories.find(category => category.id === item.categoryId)?.name ?? ''}`.toLocaleLowerCase().includes(normalizedQuery)))
  return { table, restaurantName: selectRestaurantName(state, queryName), currency: state.settings.currency, categories, items, cart: selectCart(state, cartLines) }
}
export function selectGuestDishView(state: AppState, itemId: string | undefined) {
  const item = selectDishSheet(state, itemId)
  if (!item) return undefined
  return { item, categoryName: selectCategories(state).find(category => category.id === item.categoryId)?.name ?? '', currency: state.settings.currency }
}
export function selectGuestOrderConfirmation(state: AppState, orderId: string | undefined) {
  const order = orderId ? state.orders[orderId] : undefined
  if (!order) return undefined
  const visit = state.visits[order.visitId]
  return { orderNumber: order.orderNo, tableId: order.tableId, tableName: state.tables[order.tableId]?.name ?? '', restaurantName: selectRestaurantName(state), total: selectVisitBill(state, order.visitId)?.total ?? 0, currency: state.settings.currency, items: order.items, itemCount: order.items.filter(item => item.status === 'active').reduce((sum, item) => sum + item.quantity, 0), visitId: visit?.id }
}
export function selectGuestOrderStatus(state: AppState, orderId: string | undefined, now = Date.now()): { label: 'Ordered' | 'Cooking' | 'Ready' | 'Eating'; detail: string; placedAt: number; preparedAt?: number; elapsedLabel: string } | undefined {
  const order = orderId ? state.orders[orderId] : undefined
  if (!order) return undefined
  if (!order.sentAt) return { label: 'Ordered', detail: 'Your order is with the team and will be sent to the kitchen shortly.', placedAt: order.createdAt, elapsedLabel: formatElapsed(now - order.createdAt) }
  const tickets = Object.values(state.ticketsByStation).flat().filter(ticket => ticket.orderId === order.id)
  const preparedAt = tickets.length && tickets.every(ticket => ticket.doneAt) ? Math.max(...tickets.map(ticket => ticket.doneAt ?? order.createdAt)) : undefined
  if (preparedAt && order.servedAt) return { label: 'Eating', detail: 'Your order has been served. Enjoy your meal.', placedAt: order.createdAt, preparedAt, elapsedLabel: formatElapsed(preparedAt - order.createdAt) }
  if (preparedAt) return { label: 'Ready', detail: 'The kitchen has finished your order.', placedAt: order.createdAt, preparedAt, elapsedLabel: formatElapsed(preparedAt - order.createdAt) }
  const readyTickets = tickets.filter(ticket => ticket.doneAt).length
  if (readyTickets > 0) return { label: 'Cooking', detail: `${readyTickets} of ${tickets.length} kitchen ${tickets.length === 1 ? 'station is' : 'stations are'} ready. Your order is still being prepared.`, placedAt: order.createdAt, elapsedLabel: formatElapsed(now - order.createdAt) }
  return { label: 'Cooking', detail: 'The kitchen is preparing your order.', placedAt: order.createdAt, elapsedLabel: formatElapsed(now - order.createdAt) }
}
export function selectGuestHelp(state: AppState, tableId: string | undefined) {
  const help = tableId ? state.help[tableId] : undefined
  if (!help) return undefined
  return {
    kindLabel: helpKindLabel(help.kind),
    statusLabel: help.status === 'on-way' ? 'A waiter is on the way' : 'Your request is with the team',
  }
}

export function selectEventAnnouncement(state: AppState, event: DomainEvent, role: Role, staffId?: string, guestTableId?: string): string | undefined {
  const orderFor = (orderId: string) => state.orders[orderId]
  const tableName = (tableId: string) => state.tables[tableId]?.name ?? ''
  const canSeeTable = (tableId: string) => {
    if (role === 'Admin' || role === 'Manager') return true
    const staff = selectStaffById(state, staffId)
    return role === 'Waiter' && Boolean(staff?.active && state.tables[tableId])
  }
  if (event.type === 'ORDER_PLACED') {
    const order = orderFor(event.orderId)
    if (!order) return undefined
    if (role === 'Waiter' && canSeeTable(order.tableId)) return `New order for ${tableName(order.tableId)} is waiting.`
    if (role === 'Manager' || role === 'Admin') return `New order received for ${tableName(order.tableId)}.`
    return undefined
  }
  if (event.type === 'SENT_TO_KITCHEN') {
    const order = orderFor(event.orderId)
    if (!order) return undefined
    if (role === 'Guest' && order.tableId === guestTableId) return 'Your order is now being prepared.'
    if (role === 'Cook') {
      const cook = selectStaffById(state, staffId)
      const hasAssignedTicket = Object.values(state.ticketsByStation).some(tickets => tickets.some(ticket => ticket.orderId === order.id && cook?.stationIds.includes(ticket.stationId)))
      if (hasAssignedTicket) return `New kitchen ticket for ${tableName(order.tableId)}.`
    }
    if (role === 'Admin' || role === 'Manager') return `New kitchen ticket for ${tableName(order.tableId)}.`
    return undefined
  }
  if (event.type === 'TICKET_DONE') {
    const ticket = Object.values(state.ticketsByStation).flat().find(item => item.id === event.ticketId)
    const order = ticket ? orderFor(ticket.orderId) : undefined
    if (!ticket || !order) return undefined
    const ready = selectOrderReady(state, order.id)
    if (role === 'Guest' && order.tableId === guestTableId) {
      if (ready) return 'Your order is ready.'
      const orderTickets = Object.values(state.ticketsByStation).flat().filter(item => item.orderId === order.id)
      return `${orderTickets.filter(item => item.doneAt).length} of ${orderTickets.length} kitchen stations are ready. Your order is still being prepared.`
    }
    if (!ready) {
      return role === 'Cook' && selectStaffById(state, staffId)?.stationIds.includes(ticket.stationId) ? `Your station ticket for ${tableName(order.tableId)} is ready.` : undefined
    }
    if ((role === 'Waiter' && canSeeTable(order.tableId)) || role === 'Admin' || role === 'Manager') return `Order for ${tableName(order.tableId)} is ready to serve.`
    if (role === 'Cook' && selectStaffById(state, staffId)?.stationIds.includes(ticket.stationId)) return 'Your station ticket is ready.'
    return undefined
  }
  if (event.type === 'SERVED') {
    const order = orderFor(event.orderId)
    return role === 'Guest' && order?.tableId === guestTableId ? 'Your order has been served.' : undefined
  }
  if (event.type === 'HELP_CALLED') {
    return (role === 'Waiter' && canSeeTable(event.tableId)) || role === 'Manager' || role === 'Admin' ? `A guest at ${tableName(event.tableId)} needs help.` : undefined
  }
  if (event.type === 'WAITER_ON_WAY') return role === 'Guest' && event.tableId === guestTableId ? 'A staff member is on the way.' : undefined
  if (event.type === 'WAITER_AT_TABLE') return role === 'Guest' && event.tableId === guestTableId ? 'Your service request was attended.' : undefined
  if (event.type === 'ORDER_ITEM_CANCELLED' || event.type === 'ORDER_ITEM_VOIDED') {
    const order = orderFor(event.orderId)
    if (!order) return undefined
    if (role === 'Cook' && !Object.values(state.ticketsByStation).some(tickets => tickets.some(ticket => ticket.orderId === order.id && selectStaffById(state, staffId)?.stationIds.includes(ticket.stationId)))) return undefined
    if (role === 'Guest' && order.tableId === guestTableId) return 'An item was removed from your order. Your bill has been updated.'
    if ((role === 'Waiter' && canSeeTable(order.tableId)) || role === 'Manager' || role === 'Admin' || role === 'Cook') return `An item for ${tableName(order.tableId)} was ${event.type === 'ORDER_ITEM_VOIDED' ? 'voided' : 'cancelled'}.`
  }
  if (event.type === 'SHARE_CASH_REQUESTED') return role === 'Waiter' || role === 'Manager' || role === 'Admin' ? `Cash payment requested for ${tableName(state.visits[event.visitId]?.tableId ?? '')}.` : undefined
  if (event.type === 'SHARE_PAID') {
    const tableId = state.visits[event.visitId]?.tableId
    if ((role === 'Waiter' && tableId && canSeeTable(tableId)) || role === 'Manager' || role === 'Admin') return state.visits[event.visitId]?.status === 'closed' ? `The bill is fully paid at ${tableName(tableId ?? '')}.` : `A bill share was paid at ${tableName(tableId ?? '')}.`
    return role === 'Guest' && tableId === guestTableId ? 'Your share was paid in this demo.' : undefined
  }
  if (event.type === 'CASH_CONFIRMED') {
    const tableId = state.visits[event.visitId]?.tableId
    if ((role === 'Waiter' && tableId && canSeeTable(tableId)) || role === 'Manager' || role === 'Admin') return state.visits[event.visitId]?.status === 'closed' ? `The bill is fully paid at ${tableName(tableId ?? '')}.` : `Cash payment confirmed at ${tableName(tableId ?? '')}.`
    return role === 'Guest' && tableId === guestTableId ? 'Your cash payment was confirmed.' : undefined
  }
  if (event.type === 'MEAL_FINISHED') {
    const tableId = state.visits[event.visitId]?.tableId
    return role === 'Guest' && tableId === guestTableId ? 'Enjoyed your meal? You can request the bill whenever you’re ready.' : (role === 'Waiter' && tableId && canSeeTable(tableId)) || role === 'Manager' || role === 'Admin' ? `Meal finished at ${tableName(tableId ?? '')}.` : undefined
  }
  if (event.type === 'TABLE_CLEARED') return role === 'Waiter' && canSeeTable(event.tableId) || role === 'Manager' || role === 'Admin' ? `${tableName(event.tableId)} is clear and ready for the next guests.` : undefined
  if (event.type === 'RATED') {
    const tableId = state.visits[event.visitId]?.tableId
    return (role === 'Waiter' && tableId && canSeeTable(tableId)) || role === 'Manager' || role === 'Admin' ? `A guest rated ${tableName(tableId ?? '')} ${event.stars} out of 5.` : undefined
  }
  return undefined
}

export const selectRestaurantName = (state: AppState, queryName?: string): string => state.restaurantNameEdited ? state.settings.restaurantName : queryName?.trim() || state.settings.restaurantName
export const selectOrder = (state: AppState, orderId: string): Order | undefined => state.orders[orderId]
export const selectVisit = (state: AppState, visitId: string): Visit | undefined => state.visits[visitId]
export const selectVisitForTable = (state: AppState, tableId: string): Visit | undefined => {
  const visitId = state.occupiedVisitByTable[tableId]
  return visitId ? state.visits[visitId] : undefined
}
export const selectOpenVisitId = (state: AppState, tableId: string | undefined): string | undefined => {
  if (!tableId) return undefined
  const visitId = state.openVisitByTable[tableId]
  const visit = visitId ? state.visits[visitId] : undefined
  return visit?.startedBy === 'simulator' ? undefined : visitId
}
export const ticketsByStation = (state: AppState): Record<string, Ticket[]> => state.ticketsByStation

export function selectKitchenColumns(state: AppState): KitchenColumn[] {
  const ids = new Set([...Object.keys(state.stations), ...Object.keys(state.ticketsByStation)])
  return [...ids].map(id => ({ id, name: state.stations[id]?.name ?? id, archived: state.stations[id]?.archived ?? true, tickets: state.ticketsByStation[id] ?? [] }))
}

export function selectRatingsForManager(state: AppState) {
  return Object.values(state.visits).filter(visit => visit.rated !== undefined).map(visit => ({ tableName: state.tables[visit.tableId]?.name ?? '', stars: visit.rated!, ratedAt: visit.ratedAt ?? visit.closedAt ?? visit.diningFinishedAt ?? visit.startedAt }))
    .sort((left, right) => right.ratedAt - left.ratedAt)
}

export function selectOwnerManagement(state: AppState) {
  const categories = selectCategories(state)
  const stations = selectActiveStations(state)
  return {
    restaurantName: state.settings.restaurantName,
    currency: state.settings.currency,
    categories,
    stations,
    dishes: Object.values(state.menu).sort((a, b) => a.name.localeCompare(b.name)).map(item => ({ ...item, categoryName: categories.find(category => category.id === item.categoryId)?.name ?? '', stationName: state.stations[item.stationId]?.name ?? '' })),
    columns: selectKitchenColumns(state).map(column => ({ name: column.name, tickets: column.tickets.flatMap(ticket => ticket.itemIds.map(itemId => {
      const item = state.orders[ticket.orderId]?.items.find(line => line.id === itemId)
      return item ? { key: `${ticket.id}:${item.id}`, label: `${item.quantity} × ${item.name}` } : undefined
    })).filter((item): item is { key: string; label: string } => Boolean(item)) })),
  }
}

export function selectTableState(tableId: string, state: AppState): TableState {
  if (state.help[tableId]) return 'HELP'
  return selectTablePhase(tableId, state)
}

export function selectTablePhase(tableId: string, state: AppState): Exclude<TableState, 'HELP'> {
  const visit = selectVisitForTable(state, tableId)
  if (!visit) return 'FREE'
  if (visit.status === 'closed') return 'PAID'
  if (state.help[tableId]?.kind === 'bill' || visit.payments.length) return 'BILL'
  const orders = visit.orderIds.map(id => state.orders[id]).filter((order): order is Order => Boolean(order))
  if (!orders.length) return visit.startedBy.startsWith('guest:') ? 'ORDERING' : 'OCCUPIED'
  const active = orders.filter(order => order.items.some(item => item.status === 'active'))
  if (active.some(order => !order.sentAt)) return 'WAITING'
  const unserved = active.filter(order => order.sentAt && !order.servedAt)
  if (unserved.some(order => !selectOrderReady(state, order.id))) return 'COOKING'
  if (unserved.length) return 'READY'
  if (visit.diningFinishedAt) return 'SITTING'
  if (orders.some(order => order.servedAt)) return 'EATING'
  return 'OCCUPIED'
}

export function selectVisitBill(state: AppState, visitId: string) {
  const visit = state.visits[visitId]
  if (!visit) return undefined
  if (visit.billFrozen) return visit.billFrozen
  const items = visit.orderIds.flatMap(id => state.orders[id]?.items ?? []).filter(item => item.status === 'active')
  const base = calculateBill(items, state.settings)
  return { ...base, tipPercent: visit.tipPercent, restaurantName: state.settings.restaurantName }
}

export function selectGuestBill(state: AppState, visitId: string | undefined) {
  const visit = visitId ? state.visits[visitId] : undefined
  const bill = visit ? selectVisitBill(state, visit.id) : undefined
  if (!visit || !bill) return undefined
  const orders = visit.orderIds.map(id => state.orders[id]).filter((order): order is Order => Boolean(order))
  const shares = selectShareAmounts(state, visit.id)
  const payments = visit.payments
  const activeOrders = orders.filter(order => order.items.some(item => item.status === 'active'))
  const canPay = activeOrders.length > 0 && activeOrders.every(order => order.servedAt !== undefined)
  return {
    visit,
    bill,
    tipTotal: tipAmount(bill.total, bill.tipPercent),
    amountDue: bill.total + tipAmount(bill.total, bill.tipPercent),
    paymentMethods: state.settings.paymentMethods,
    tipOptions: state.settings.tipOptions,
    lines: orders.flatMap(order => order.items.filter(item => item.status === 'active').map(item => ({ ...item, orderNumber: order.orderNo, lineTotal: item.price * item.quantity }))),
    diners: visit.diners,
    shares,
    payments,
    canPay,
    paid: visit.status === 'closed',
    outstanding(dinerId: string) {
      const share = shares.find(item => item.dinerId === dinerId)
      if (!share) return 0
      return Math.max(0, share.total - payments.filter(payment => payment.dinerId === dinerId && payment.status !== 'cash-pending').reduce((sum, payment) => sum + payment.amount, 0))
    },
    cashPending(dinerId: string) { return payments.some(payment => payment.dinerId === dinerId && payment.status === 'cash-pending') },
  }
}

export function selectGuestRewardsPreview(state: AppState, visitId: string | undefined) {
  const visit = visitId ? state.visits[visitId] : undefined
  const bill = visit ? selectVisitBill(state, visit.id) : undefined
  const rewards = state.settings.rewards
  if (!visit || !bill || !rewards.enabled) return undefined
  const earned = Math.floor(bill.subtotal / rewards.earnEvery)
  const balance = rewards.startBalance
  return { balance, earned, projectedBalance: balance + earned, threshold: rewards.threshold, rewardName: rewards.rewardName, progress: Math.min(100, Math.round((balance + earned) / rewards.threshold * 100)) }
}

export function selectGuestExtras(state: AppState, visitId: string | undefined) {
  return { wifi: state.settings.wifi, quiz: state.settings.quizContent, rewards: selectGuestRewardsPreview(state, visitId) }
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

export function selectGuestSplitPreview(state: AppState, visitId: string | undefined, count: number, percent: number) {
  const bill = visitId ? selectVisitBill(state, visitId) : undefined
  if (!bill || !Number.isInteger(count) || count < 1) return []
  const tip = tipAmount(bill.total, percent)
  const total = bill.total + tip
  return splitWeighted(total, Array(count).fill(1)).map((amount, index) => ({ number: index + 1, amount }))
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
  if (role === 'Admin') return path === '/admin' || path.startsWith('/admin/') || ['/manager', '/manager/menu', '/manager/tables', '/manager/stations', '/manager/settings', '/manager/staff'].includes(path)
  const routes: Record<Role, string[]> = {
    Guest: ['/t/', '/menu'], Admin: ['/admin'], Manager: ['/manager', '/manager/menu', '/manager/tables', '/manager/stations', '/staff/floor'],
    Waiter: ['/staff', '/staff/floor'], Cook: ['/kitchen'],
  }
  return (routes[role] ?? []).some(route => route === '/t/' ? path.startsWith(route) : path === route)
}

export function selectTableGrid(state: AppState): { tableId: string; name: string; state: TableState }[] {
  return selectActiveTables(state).map(table => ({ tableId: table.id, name: table.name, state: selectTableState(table.id, state) }))
}

export function eventActorName(state: AppState, event: DomainEvent): string {
  return state.staff[event.actorId]?.name ?? event.actorId
}
