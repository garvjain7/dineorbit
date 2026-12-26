import { expect, test } from '@playwright/test'

async function signInAsWaiter(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByText('Demo accounts').click()
  const waiter = page.locator('.demo-account-list article').filter({ hasText: 'waiter.north' })
  await waiter.getByRole('button', { name: 'Use' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/staff$/)
}

test('waiter Inbox, manual order sheet, and Floor fit mobile and desktop', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAsWaiter(page)
  await expect(page.getByRole('heading', { name: 'Needs you now' })).toBeVisible()
  await page.screenshot({ path: 'test-results/waiter-inbox-390x844.png' })

  await page.getByRole('button', { name: '+ New order' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.screenshot({ path: 'test-results/waiter-new-order-390x844.png' })
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('link', { name: 'Floor' }).click()
  await expect(page.getByRole('heading', { name: 'Floor map' })).toBeVisible()
  await page.screenshot({ path: 'test-results/waiter-floor-390x844.png' })
  await expect(page.getByRole('button', { name: 'Hide details' })).toBeVisible()
  await page.getByRole('button', { name: 'Hide details' }).click()
  await expect(page.locator('.waiter-table-detail')).toBeHidden()
  await page.locator('.floor-map-table').first().click()
  await expect(page.locator('.waiter-table-detail')).toBeVisible()

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByRole('link', { name: 'Inbox' }).click()
  await page.screenshot({ path: 'test-results/waiter-inbox-1280x800.png' })
  await page.getByRole('button', { name: '+ New order' }).click()
  await page.screenshot({ path: 'test-results/waiter-new-order-1280x800.png' })
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('link', { name: 'Floor' }).click()
  await page.screenshot({ path: 'test-results/waiter-floor-1280x800.png' })
})
