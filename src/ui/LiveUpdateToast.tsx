import { useEffect, useState } from 'react'
import type { Role } from '../core/events'
import { selectEventAnnouncement } from '../core/selectors'
import { useDineOrbitStore } from '../core/store'

type Notice = { id: string; message: string }

export function LiveUpdateToast({ role, staffId, guestTableId }: { role: Role; staffId?: string; guestTableId?: string }) {
  const eventStore = useDineOrbitStore(state => state.eventStore)
  const [notice, setNotice] = useState<Notice>()

  useEffect(() => {
    let dismissTimer: number | undefined
    const unsubscribe = eventStore.subscribe(event => {
      if (staffId && event.actorId === staffId) return
      const current = useDineOrbitStore.getState().domain
      const message = selectEventAnnouncement(current, event, role, staffId, guestTableId)
      if (!message) return
      setNotice({ id: event.id, message })
      if (dismissTimer !== undefined) globalThis.clearTimeout(dismissTimer)
      dismissTimer = globalThis.setTimeout(() => setNotice(undefined), 6000)
    })
    return () => {
      unsubscribe()
      if (dismissTimer !== undefined) globalThis.clearTimeout(dismissTimer)
    }
  }, [eventStore, guestTableId, role, staffId])

  if (!notice) return null
  return <div className={`live-update-toast${role === 'Guest' ? ' is-guest' : ''}`} role="status" aria-live="polite" key={notice.id}>
    <span className="live-update-dot" aria-hidden="true" />
    <span>{notice.message}</span>
    <button type="button" aria-label="Dismiss update" onClick={() => setNotice(undefined)}>Dismiss</button>
  </div>
}
