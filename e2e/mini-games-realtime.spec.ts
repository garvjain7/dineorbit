import { expect, test, type Browser, type Page } from '@playwright/test'
import { loadEnv } from 'vite'

const env = loadEnv('development', process.cwd(), 'VITE_')
const canRunRealtime = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY)

async function openWaitingScreen(page: Page, tableNumber: string) {
  await page.route('**/api/guest-otp', async route => {
    const body = route.request().postDataJSON() as { action?: string }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body.action === 'send' ? { challengeId: 'e2e-game-check' } : { verified: true }) })
  })
  await page.goto('/menu')
  await page.locator('.guest-dish').first().getByRole('button', { name: /^Add / }).click()
  await page.getByRole('button', { name: 'Review order' }).click()
  await page.getByLabel('Enter your table number').fill(tableNumber)
  await page.getByRole('button', { name: 'Confirm table number' }).click()
  await page.getByRole('button', { name: 'Place order' }).click()
  await page.getByLabel('Email', { exact: true }).fill(`game-${tableNumber}@example.test`)
  await page.getByLabel('Mobile number').fill('9876543210')
  await page.getByRole('button', { name: 'Verify email via OTP' }).click()
  await page.getByLabel('OTP digit 1 of 6').fill('123456')
  await page.getByRole('button', { name: 'Verify OTP and place order' }).click()
  await expect(page.getByRole('heading', { name: 'Your order is being prepared' })).toBeVisible()
}

async function openTicTacToe(page: Page) {
  await page.getByRole('button', { name: 'Play games Three quick mini-games' }).click()
  await page.getByRole('button', { name: /Tic-Tac-Toe/ }).click()
}

test('two independent browser contexts synchronize a Tic-Tac-Toe move through Supabase', async ({ browser }: { browser: Browser }) => {
  test.skip(!canRunRealtime, 'Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to run the live Realtime test.')
  const firstContext = await browser.newContext()
  const secondContext = await browser.newContext()
  const first = await firstContext.newPage()
  const second = await secondContext.newPage()
  try {
    await Promise.all([openWaitingScreen(first, '1'), openWaitingScreen(second, '2')])
    await openTicTacToe(first)
    await first.getByRole('button', { name: /Two players/ }).click()
    await first.getByRole('button', { name: 'Create room' }).click()
    const code = await first.locator('.game-room-code strong').innerText()
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)

    await openTicTacToe(second)
    await second.getByRole('button', { name: /Two players/ }).click()
    await second.getByLabel('Or enter a room code').fill(code)
    await second.getByRole('button', { name: 'Join room' }).click()
    await expect(first.getByText('T2 joined')).toBeVisible({ timeout: 15_000 })
    await first.getByRole('button', { name: 'Start playing' }).click()
    await second.getByRole('button', { name: 'Start playing' }).click()
    await first.getByRole('button', { name: 'Square 1, empty' }).click()
    await expect(second.getByRole('button', { name: 'Square 1, X' })).toBeVisible({ timeout: 10_000 })
    await expect(first.getByRole('button', { name: 'Square 1, X' })).toBeVisible()
  } finally {
    await Promise.all([firstContext.close(), secondContext.close()])
  }
})

test('single-player mini-games run locally and do not need Supabase', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openWaitingScreen(page, '1')
  await openTicTacToe(page)
  await page.getByRole('button', { name: /Single player/ }).click()
  await page.getByRole('button', { name: 'Square 1, empty' }).click()
  await expect(page.getByRole('button', { name: 'Square 5, O' })).toBeVisible()
  await page.getByRole('button', { name: 'Exit game' }).click()

  await page.getByRole('button', { name: 'Play games Three quick mini-games' }).click()
  await page.getByRole('button', { name: /Memory Match/ }).click()
  await page.getByRole('button', { name: /Single player/ }).click()
  await page.getByRole('button', { name: 'Card 1, hidden' }).click()
  await page.getByRole('button', { name: 'Card 2, hidden' }).click()
  await expect(page.locator('.memory-match-grid button').filter({ hasText: /^\d+$/ }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Exit game' }).click()

  await page.getByRole('button', { name: 'Play games Three quick mini-games' }).click()
  await page.getByRole('button', { name: /Rock Paper Scissors/ }).click()
  await page.getByRole('button', { name: /Single player/ }).click()
  await page.getByRole('button', { name: 'rock', exact: true }).click()
  await expect(page.locator('.rps-reveal')).toBeVisible()
  await expect(page.locator('.rps-reveal')).toContainText('vs')
})
