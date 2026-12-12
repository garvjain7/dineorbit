import type { DomainEvent, OrderLineSnapshot, TableId } from '../core/events'
import type { AppState } from '../core/reducer'
import { selectActiveTables, selectMenuItems, selectVisitForTable } from '../core/selectors'
import type { AppendOptions } from '../core/storage'

export type StateReader = () => AppState
export type EventEmitter = (event: DomainEvent, options?: AppendOptions) => unknown

/** Generates a simulated guest from current active tables and menu data only. */
export class AmbientSimulator {
  private cursor = 0
  private paused = false
  constructor(private readonly read: StateReader, private readonly emit: EventEmitter, private readonly now: () => number = Date.now) {}

  setPaused(paused: boolean): void { this.paused = paused }
  tick(): void {
    const state = this.read()
    if (this.paused || !state.settings.demo.ambientEnabled) return
    if (Object.values(state.visits).some(visit => visit.status === 'open' && visit.startedBy === 'simulator')) return
    const tables = selectActiveTables(state).filter(table => !state.occupiedVisitByTable[table.id])
    const items = selectMenuItems(state).filter(item => item.available && !state.stations[item.stationId]?.archived)
    if (!tables.length || !items.length) return
    const table = tables[this.cursor % tables.length]
    const item = items[this.cursor % items.length]
    if (!table || !item) return
    this.cursor += 1
    this.simulateGuestAtTable(table.id, item.id)
  }

  simulateGuestAtTable(tableId: TableId, itemId?: string): boolean {
    const state = this.read()
    const table = state.tables[tableId]
    const item = itemId ? state.menu[itemId] : selectMenuItems(state).find(candidate => candidate.available && !state.stations[candidate.stationId]?.archived)
    if (!table || table.archived || state.occupiedVisitByTable[tableId] || !item || item.archived || !item.available || state.stations[item.stationId]?.archived) return false
    const orderNo = state.nextOrderNo
    const visit = selectVisitForTable(state, tableId)
    const serial = `${orderNo}:${tableId}:${item.id}`
    const visitId = visit?.id ?? `ambient-visit:${serial}`
    const roundId = visit?.roundIds.at(-1) ?? `ambient-round:${serial}`
    const ts = this.now()
    const base = { ts, actorId: 'simulator' }
    if (!visit) this.emit({ ...base, id: `ambient:${serial}:session`, type: 'SESSION_STARTED', tableId, visitId }, { persist: false })
    else if (!visit.roundIds.length) this.emit({ ...base, id: `ambient:${serial}:round`, type: 'ROUND_ADDED', visitId, roundId }, { persist: false })
    const orderId = `ambient-order:${serial}`
    const line: OrderLineSnapshot = { id: `${orderId}:line`, itemId: item.id, name: item.name, quantity: 1, price: item.price, stationId: item.stationId, prepMinutes: item.prepMinutes, half: false, status: 'active' }
    this.emit({ ...base, id: `ambient:${serial}:placed`, type: 'ORDER_PLACED', tableId, visitId, orderId, roundId, items: [line] }, { persist: false })
    this.emit({ ...base, id: `ambient:${serial}:sent`, type: 'SENT_TO_KITCHEN', orderId }, { persist: false })
    return true
  }
}
