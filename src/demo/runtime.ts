import { runAsDirectorLeader } from '../core/director'
import { subscribeToClock } from '../core/clock'
import type { DomainEvent } from '../core/events'
import { AmbientSimulator } from './ambientSimulator'
import { useDineOrbitStore } from '../core/store'

const simulator = new AmbientSimulator(
  () => useDineOrbitStore.getState().domain,
  (event, options) => useDineOrbitStore.getState().eventStore.append(event, options),
)

let started = false
export function startDemoRuntime(): void {
  if (started || typeof window === 'undefined') return
  started = true
  const controller = new AbortController()
  void runAsDirectorLeader(controller.signal, async signal => {
    const unsubscribe = subscribeToClock(now => {
      const state = useDineOrbitStore.getState().domain
      simulator.tick()
      const emit = (event: DomainEvent) => useDineOrbitStore.getState().eventStore.append(event)
      for (const tickets of Object.values(state.ticketsByStation)) for (const ticket of tickets) {
        if (ticket.doneAt || (now - ticket.startedAt) * state.settings.demo.speed < (state.orders[ticket.orderId]?.items.filter(item => ticket.itemIds.includes(item.id)).reduce((max, item) => Math.max(max, item.prepMinutes), 0) ?? 0) * 60_000) continue
        emit({ id: `auto:done:${ticket.id}`, ts: now, actorId: Object.values(state.staff).find(person => person.active && person.role === 'Cook' && person.stationIds.includes(ticket.stationId))?.id ?? 'system', type: 'TICKET_DONE', ticketId: ticket.id })
      }
      const updated = useDineOrbitStore.getState().domain
      if (updated.settings.demo.autopilot) for (const order of Object.values(updated.orders)) {
        if (!order.sentAt && now - order.createdAt >= 3000 / updated.settings.demo.speed) {
          const waiter = Object.values(updated.staff).find(person => person.active && person.role === 'Waiter')
          emit({ id: `auto:send:${order.id}`, ts: now, actorId: waiter?.id ?? 'system', type: 'SENT_TO_KITCHEN', orderId: order.id })
        }
      }
      const latest = useDineOrbitStore.getState().domain
      if (latest.settings.demo.autopilot) for (const order of Object.values(latest.orders)) {
        const tickets = Object.values(latest.ticketsByStation).flat().filter(ticket => ticket.orderId === order.id)
        if (order.sentAt && !order.servedAt && tickets.length && tickets.every(ticket => ticket.doneAt)) emit({ id: `auto:served:${order.id}`, ts: now, actorId: Object.values(updated.staff).find(person => person.active && person.role === 'Waiter')?.id ?? 'system', type: 'SERVED', orderId: order.id })
      }
    })
    await new Promise<void>(resolve => signal.addEventListener('abort', () => resolve(), { once: true }))
    unsubscribe()
  }).catch(() => { started = false })
}

export function simulateGuestAtTable(tableId: string, itemId?: string): boolean {
  return simulator.simulateGuestAtTable(tableId, itemId)
}
