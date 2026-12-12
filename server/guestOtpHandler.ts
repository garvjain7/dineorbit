import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import nodemailer from 'nodemailer'

type Challenge = {
  email: string
  mobile: string
  otp: string
  expiresAt: number
  attempts: number
  cleanup: ReturnType<typeof setTimeout>
}
type SendLimit = { sentAt: number; cleanup: ReturnType<typeof setTimeout> }
export type GuestOtpBody = { action?: unknown; email?: unknown; mobile?: unknown; challengeId?: unknown; otp?: unknown }
export type GuestOtpResult = { status: number; body: Record<string, unknown> }

const OTP_TTL_MS = 5 * 60 * 1000
const RESEND_WAIT_MS = 60 * 1000
const MAX_ATTEMPTS = 5
const challenges = new Map<string, Challenge>()
const sendLimits = new Map<string, SendLimit>()

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^\S+@\S+\.\S+$/.test(value.trim())
}

function validMobile(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const digits = value.replace(/\D/g, '')
  return digits.length >= 7 && digits.length <= 15
}

function clearChallenge(id: string) {
  const challenge = challenges.get(id)
  if (challenge) clearTimeout(challenge.cleanup)
  challenges.delete(id)
}

function safeCodeMatch(expected: string, received: string): boolean {
  const left = Buffer.from(expected)
  const right = Buffer.from(received.trim())
  return left.length === right.length && timingSafeEqual(left, right)
}

export async function handleGuestOtp(method: string | undefined, body: GuestOtpBody, clientKey = 'local'): Promise<GuestOtpResult> {
  if (method !== 'POST') return { status: 405, body: { error: 'Use POST for OTP requests.' } }

  if (body.action === 'send') {
    if (!validEmail(body.email) || !validMobile(body.mobile)) return { status: 400, body: { error: 'Enter a valid email and mobile number.' } }
    const email = body.email.trim().toLowerCase()
    const mobile = body.mobile.replace(/\D/g, '')
    const limitKey = `${clientKey}:${email}`
    const recent = sendLimits.get(limitKey)
    if (recent && Date.now() - recent.sentAt < RESEND_WAIT_MS) return { status: 429, body: { error: 'Please wait before requesting another code.' } }

    const user = process.env.EMAIL_USER
    const appPassword = process.env.EMAIL_APP_PASSWORD
    if (!user || !appPassword) return { status: 503, body: { error: 'Email delivery is not configured on the server.' } }

    const otp = String(randomInt(0, 1_000_000)).padStart(6, '0')
    const challengeId = randomUUID()
    const cleanup = setTimeout(() => clearChallenge(challengeId), OTP_TTL_MS)
    challenges.set(challengeId, { email, mobile, otp, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0, cleanup })

    try {
      const transporter = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass: appPassword.replace(/\s/g, '') } })
      await transporter.sendMail({
        from: { name: 'DineOrbit', address: user },
        to: email,
        subject: 'Your DineOrbit sign-in code',
        text: `Verify your email for DineOrbit\n\nYour six-digit verification code is: ${otp}\n\nThis code expires in 5 minutes. Enter it on the DineOrbit checkout screen to verify your email and place your order.\n\nIf you did not request this code, you can ignore this message. Do not share this code with anyone.`,
        html: `<!doctype html><html><body style="margin:0;background:#f7f5ef;color:#26312a;font-family:Arial,Helvetica,sans-serif"><div style="max-width:520px;margin:32px auto;padding:28px 24px;background:#ffffff;border:1px solid #e4e4dc;border-radius:12px"><p style="margin:0 0 22px;color:#657168;font-size:13px;font-weight:700;letter-spacing:1px">DINEORBIT</p><h1 style="margin:0 0 12px;font-size:24px;line-height:1.25">Verify your email</h1><p style="margin:0 0 20px;font-size:16px;line-height:1.5">Enter this code on the DineOrbit checkout screen to verify your email and place your order.</p><p style="margin:0 0 20px;padding:16px;background:#f7f5ef;border-radius:8px;text-align:center;font-family:monospace;font-size:32px;font-weight:700;letter-spacing:8px">${otp}</p><p style="margin:0 0 14px;color:#48534b;font-size:14px;line-height:1.5">This code expires in 5 minutes. For your security, don’t share it with anyone.</p><p style="margin:0;color:#657168;font-size:13px;line-height:1.5">If you didn’t request this code, you can ignore this email.</p></div></body></html>`,
      })
      const cleanupLimit = setTimeout(() => sendLimits.delete(limitKey), RESEND_WAIT_MS)
      sendLimits.set(limitKey, { sentAt: Date.now(), cleanup: cleanupLimit })
      return { status: 200, body: { challengeId, expiresInSeconds: OTP_TTL_MS / 1000 } }
    } catch (error: unknown) {
      clearChallenge(challengeId)
      const smtpError = error && typeof error === 'object' ? error as { code?: unknown; responseCode?: unknown; command?: unknown } : {}
      console.error('[guest-otp] Email delivery failed', {
        code: typeof smtpError.code === 'string' ? smtpError.code : 'UNKNOWN',
        responseCode: typeof smtpError.responseCode === 'number' ? smtpError.responseCode : undefined,
        command: typeof smtpError.command === 'string' ? smtpError.command : undefined,
      })
      return { status: 502, body: { error: 'We could not send the email. Check the address and try again.' } }
    }
  }

  if (body.action === 'verify') {
    if (typeof body.challengeId !== 'string' || !validEmail(body.email) || !validMobile(body.mobile) || typeof body.otp !== 'string' || !/^\d{6}$/.test(body.otp)) {
      return { status: 400, body: { error: 'Enter the verification code sent to your email.' } }
    }
    const challenge = challenges.get(body.challengeId)
    if (!challenge || Date.now() >= challenge.expiresAt) {
      clearChallenge(body.challengeId)
      return { status: 400, body: { error: 'This code has expired. Request a new one.' } }
    }
    if (challenge.email !== body.email.trim().toLowerCase() || challenge.mobile !== body.mobile.replace(/\D/g, '')) {
      return { status: 400, body: { error: 'The contact details do not match this code.' } }
    }
    challenge.attempts += 1
    if (!safeCodeMatch(challenge.otp, body.otp)) {
      if (challenge.attempts >= MAX_ATTEMPTS) clearChallenge(body.challengeId)
      return { status: 400, body: { error: challenge.attempts >= MAX_ATTEMPTS ? 'Too many attempts. Request a new code.' : 'That code is incorrect.' } }
    }
    clearChallenge(body.challengeId)
    return { status: 200, body: { verified: true } }
  }

  return { status: 400, body: { error: 'Unknown OTP action.' } }
}
