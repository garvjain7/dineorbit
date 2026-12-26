import { defineConfig } from 'vitest/config'
import { loadEnv as loadViteEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import type { Plugin } from 'vite'
import { handleGuestOtp } from './server/guestOtpHandler.js'
import { handleGuestBillEmail } from './server/guestBillEmailHandler.js'

function demoEmailDevApi(): Plugin {
  return {
    name: 'dineorbit-demo-email-dev-api',
    configureServer(server) {
      const registerRoute = (path: string, handler: (method: string | undefined, body: Record<string, unknown>, clientKey: string) => Promise<{ status: number; body: object }>) => {
        server.middlewares.use(path, async (req, res) => {
        const chunks: Uint8Array[] = []
        let size = 0
        for await (const chunk of req) {
          const data = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
          size += data.byteLength
          if (size > 48_000) { res.statusCode = 413; res.end(JSON.stringify({ error: 'Request is too large.' })); return }
          chunks.push(data)
        }
        let body: Record<string, unknown>
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown> }
        catch { res.statusCode = 400; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ error: 'Invalid request.' })); return }
        const result = await handler(req.method, body, req.socket.remoteAddress ?? 'local')
        res.statusCode = result.status
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result.body))
      })
      }
      registerRoute('/api/guest-otp', (method, body, clientKey) => handleGuestOtp(method, body, clientKey))
      registerRoute('/api/guest-bill', (method, body, clientKey) => handleGuestBillEmail(method, body, clientKey))
    },
  }
}

export default defineConfig(({ mode }) => {
  const emailEnv = loadViteEnv(mode, process.cwd(), 'EMAIL_')
  if (!process.env.EMAIL_USER && emailEnv.EMAIL_USER) process.env.EMAIL_USER = emailEnv.EMAIL_USER
  if (!process.env.EMAIL_APP_PASSWORD && emailEnv.EMAIL_APP_PASSWORD) process.env.EMAIL_APP_PASSWORD = emailEnv.EMAIL_APP_PASSWORD
  return {
    plugins: [react(), tailwindcss(), demoEmailDevApi()],
    test: { include: ['tests/**/*.test.ts'], environment: 'node' },
  }
})
