import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleGuestBillEmail } from '../server/guestBillEmailHandler.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request.' })
  const forwardedFor = req.headers['x-forwarded-for']
  const clientKey = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(',')[0]?.trim() ?? 'unknown'
  const result = await handleGuestBillEmail(req.method, req.body as Record<string, unknown>, clientKey)
  return res.status(result.status).json(result.body)
}
