import type { Handler } from '@netlify/functions'
import { handleGuestBillEmail } from '../../server/guestBillEmailHandler'

export const handler: Handler = async event => {
  let body: Record<string, unknown>
  try { body = event.body ? JSON.parse(event.body) as Record<string, unknown> : {} }
  catch { return { statusCode: 400, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }, body: JSON.stringify({ error: 'Invalid request.' }) } }
  const clientKey = event.headers['x-nf-client-connection-ip'] ?? event.headers['x-forwarded-for']?.split(',')[0]?.trim() ?? 'unknown'
  const result = await handleGuestBillEmail(event.httpMethod, body, clientKey)
  return { statusCode: result.status, headers: { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' }, body: JSON.stringify(result.body) }
}
