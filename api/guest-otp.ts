import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleGuestOtp } from '../server/guestOtpHandler.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Invalid request.' })
  const forwardedFor = req.headers['x-forwarded-for']
  const clientKey = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(',')[0]?.trim() ?? 'unknown'
  const result = await handleGuestOtp(req.method, req.body, clientKey)
  return res.status(result.status).json(result.body)
}
