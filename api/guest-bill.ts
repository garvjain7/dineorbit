import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleGuestBillEmail } from '../server/guestBillEmailHandler'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request.' })
  const result = await handleGuestBillEmail(req.method, req.body as Record<string, unknown>)
  return res.status(result.status).json(result.body)
}
