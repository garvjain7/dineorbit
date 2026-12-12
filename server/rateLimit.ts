type WindowEntry = { count: number; expiresAt: number }

export function createRateLimiter(limit: number, windowMs: number, now: () => number = Date.now) {
  const entries = new Map<string, WindowEntry>()
  return (key: string): boolean => {
    const current = now()
    const entry = entries.get(key)
    if (!entry || current >= entry.expiresAt) {
      entries.set(key, { count: 1, expiresAt: current + windowMs })
      return true
    }
    if (entry.count >= limit) return false
    entry.count += 1
    return true
  }
}
