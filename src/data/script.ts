import type { DomainEvent } from '../core/events'

/** Optional demo hints keyed by event vocabulary; never dispatched into the core log. */
export type GuidedHint = { afterIdleMs: number; eventType?: DomainEvent['type']; message: string }
export const guidedHints: GuidedHint[] = [
  { afterIdleMs: 4000, eventType: 'ORDER_PLACED', message: 'Choose a dish to start an order.' },
  { afterIdleMs: 4000, eventType: 'SENT_TO_KITCHEN', message: 'Send the order to the kitchen.' },
]
