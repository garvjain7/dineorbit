import { defineConfig, devices } from '@playwright/test'
import path from 'node:path'

process.env.PLAYWRIGHT_BROWSERS_PATH ??= path.resolve('.playwright-browsers')

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: { command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173 --strictPort --bypass-lock', url: 'http://127.0.0.1:4173', reuseExistingServer: !process.env.CI, timeout: 30_000, gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 } },
})
