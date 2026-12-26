import nodemailer from 'nodemailer'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { GuestBillEmail } from './GuestBillEmail.js'
import { createRateLimiter } from './rateLimit.js'

type BillLine = { name: string; quantity: number; unitPrice: number; total: number }
type BillEmailRequest = {
  email: string
  restaurantName: string
  tableName: string
  orderNumber: string
  currency: { code: string; locale: string; decimals: number }
  lines: BillLine[]
  subtotal: number
  serviceCharge: number
  tax: number
  tip: number
  total: number
  amountPaid: number
  paymentMethod: string
  paymentStatus: 'confirmed' | 'partially-paid' | 'cash-pending'
}

type Result = { status: number; body: { sent?: boolean; error?: string } }
const allowBillEmail = createRateLimiter(3, 10 * 60_000)

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

function safeText(value: unknown, maxLength: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength
}

function safeAmount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function formatAmount(amount: number, currency: BillEmailRequest['currency']) {
  return new Intl.NumberFormat(currency.locale, {
    style: 'currency', currency: currency.code,
    minimumFractionDigits: currency.decimals, maximumFractionDigits: currency.decimals,
  }).format(amount / (10 ** currency.decimals))
}

function validateRequest(value: Record<string, unknown>): value is BillEmailRequest {
  const currency = value.currency as Record<string, unknown> | undefined
  const lines = value.lines
  return validEmail(value.email)
    && safeText(value.restaurantName, 120)
    && safeText(value.tableName, 50)
    && safeText(value.orderNumber, 40)
    && Boolean(currency && typeof currency.code === 'string' && /^[A-Z]{3}$/.test(currency.code)
      && typeof currency.locale === 'string' && currency.locale.length <= 35
      && Number.isInteger(currency.decimals) && Number(currency.decimals) >= 0 && Number(currency.decimals) <= 3)
    && Array.isArray(lines) && lines.length > 0 && lines.length <= 80
    && lines.every(line => line && typeof line === 'object' && safeText(line.name, 120)
      && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 999
      && safeAmount(line.unitPrice) && safeAmount(line.total) && line.total === line.unitPrice * line.quantity)
    && safeAmount(value.subtotal) && safeAmount(value.serviceCharge) && safeAmount(value.tax)
    && safeAmount(value.tip) && safeAmount(value.total) && safeAmount(value.amountPaid)
    && value.subtotal === (lines as BillLine[]).reduce((sum, line) => sum + line.total, 0)
    && value.total === Number(value.subtotal) + Number(value.serviceCharge) + Number(value.tax) + Number(value.tip)
    && value.amountPaid <= value.total
    && safeText(value.paymentMethod, 60)
    && (value.paymentStatus === 'confirmed' || value.paymentStatus === 'partially-paid' || value.paymentStatus === 'cash-pending')
}

function renderEmail(data: BillEmailRequest) {
  const money = (amount: number) => formatAmount(amount, data.currency)
  const restaurant = data.restaurantName
  const table = data.tableName
  const order = data.orderNumber
  const status = data.paymentStatus === 'cash-pending' ? 'Cash payment requested' : data.paymentStatus === 'partially-paid' ? 'Part payment recorded' : 'Payment confirmed'
  const subjectStatus = data.paymentStatus === 'cash-pending' ? 'Bill copy · cash pending' : 'Your bill copy'
  const balance = Math.max(0, data.total - data.amountPaid)
  const text = [
    `${restaurant} · ${subjectStatus}`,
    `Table ${table} · Order #${order}`,
    '',
    ...data.lines.map(line => `• ${line.quantity} × ${line.name} — ${formatAmount(line.total, data.currency)}`),
    '',
    `Subtotal: ${formatAmount(data.subtotal, data.currency)}`,
    ...(data.serviceCharge ? [`Service charge: ${formatAmount(data.serviceCharge, data.currency)}`] : []),
    ...(data.tax ? [`Tax: ${formatAmount(data.tax, data.currency)}`] : []),
    `Bill total: ${formatAmount(data.subtotal + data.serviceCharge + data.tax, data.currency)}`,
    ...(data.tip ? [`Tip: ${formatAmount(data.tip, data.currency)}`] : []),
    `Total including tip: ${formatAmount(data.total, data.currency)}`,
    `${status} · ${data.paymentMethod}`,
    `Paid: ${formatAmount(data.amountPaid, data.currency)}`,
    ...(balance ? [`Balance: ${formatAmount(balance, data.currency)}`] : []),
    '',
    'This is a DineOrbit demo. No real payment was processed.',
  ].filter(line => line !== undefined).join('\n')

  const statusColor = data.paymentStatus === 'cash-pending' ? '#89631c' : '#35634b'
  const stamp = data.paymentStatus === 'cash-pending' ? 'CASH PENDING' : data.paymentStatus === 'partially-paid' ? 'PART PAID' : 'PAID'
  const amounts = [
    { label: 'Subtotal', value: money(data.subtotal) },
    ...(data.serviceCharge ? [{ label: 'Service charge', value: money(data.serviceCharge) }] : []),
    ...(data.tax ? [{ label: 'Tax', value: money(data.tax) }] : []),
    { label: 'Bill total', value: money(data.subtotal + data.serviceCharge + data.tax) },
    ...(data.tip ? [{ label: 'Tip', value: money(data.tip) }] : []),
    { label: 'TOTAL', value: money(data.total), strong: true },
  ]
  const html = `<!doctype html>${renderToStaticMarkup(createElement(GuestBillEmail, {
    restaurantName: data.restaurantName,
    tableName: data.tableName,
    orderNumber: data.orderNumber,
    items: data.lines.map(line => ({ name: line.name, quantity: line.quantity, unitPrice: money(line.unitPrice), total: money(line.total) })),
    amounts,
    status,
    stamp,
    statusColor,
    paymentMethod: data.paymentMethod,
    amountPaid: money(data.amountPaid),
    balance: balance ? money(balance) : undefined,
  }))}`
  return { subject: `${subjectStatus} from ${data.restaurantName}`, text, html }
}

export async function handleGuestBillEmail(method: string | undefined, body: Record<string, unknown>, clientKey = 'unknown'): Promise<Result> {
  if (method !== 'POST') return { status: 405, body: { error: 'Use POST to send a bill copy.' } }
  if (!validateRequest(body)) return { status: 400, body: { error: 'Bill details or email address are invalid.' } }
  const rateKey = `${clientKey}:${body.email.trim().toLowerCase()}`
  if (!allowBillEmail(rateKey)) return { status: 429, body: { error: 'Too many bill emails were requested. Try again in ten minutes.' } }
  const user = process.env.EMAIL_USER
  const appPassword = process.env.EMAIL_APP_PASSWORD
  if (!user || !appPassword) return { status: 503, body: { error: 'Email delivery is not configured on the server.' } }
  try {
    const message = renderEmail(body)
    const transporter = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: appPassword.replace(/\s/g, '') } })
    await transporter.sendMail({ from: { name: 'DineOrbit', address: user }, to: body.email.trim().toLowerCase(), ...message, subject: message.subject.replace(/[\r\n]/g, ' ') })
    return { status: 200, body: { sent: true } }
  } catch (error: unknown) {
    const smtpError = error && typeof error === 'object' ? error as { code?: unknown; responseCode?: unknown; command?: unknown } : {}
    console.error('[guest-bill] Email delivery failed', {
      code: typeof smtpError.code === 'string' ? smtpError.code : 'UNKNOWN',
      responseCode: typeof smtpError.responseCode === 'number' ? smtpError.responseCode : undefined,
      command: typeof smtpError.command === 'string' ? smtpError.command : undefined,
    })
    return { status: 502, body: { error: 'We could not send the bill email. You can retry without paying again.' } }
  }
}
