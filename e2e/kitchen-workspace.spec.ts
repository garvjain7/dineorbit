import { expect, test } from '@playwright/test'

async function signInAsCook(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.getByText('Demo accounts').click()
  const cook = page.locator('.demo-account-list article').filter({ hasText: 'cook.hot' })
  await cook.getByRole('button', { name: 'Use' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page).toHaveURL(/\/kitchen$/)
}

test('kitchen search, sorting, active queue, and ready group work on mobile and desktop', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signInAsCook(page)
  await expect(page.getByText('Cook · Cook Hot Line')).toBeVisible()
  await expect(page.getByRole('searchbox', { name: 'Search tickets' })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Sort active tickets' })).toHaveValue('pending-first')
  const activeTicket = page.locator('.kitchen-lane > .ticket-row').first()
  await expect(activeTicket).toBeVisible()
  const ticketLabel = await activeTicket.locator('.eyebrow').innerText()
  await page.screenshot({ path: 'test-results/kitchen-390x844.png' })

  await page.getByRole('searchbox', { name: 'Search tickets' }).fill(ticketLabel)
  await expect(page.getByText(ticketLabel)).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search tickets' }).fill('no matching table, order, or dish')
  await expect(page.getByText(/No tickets match/)).toBeVisible()
  await page.getByRole('searchbox', { name: 'Search tickets' }).clear()
  await page.getByRole('combobox', { name: 'Sort active tickets' }).selectOption('newest-first')
  await expect(page.getByRole('combobox', { name: 'Sort active tickets' })).toHaveValue('newest-first')
  await page.locator('.kitchen-lane > .ticket-row').first().getByRole('button', { name: 'Mark ready' }).click()
  await expect(page.locator('.kitchen-lane > .ticket-row')).toHaveCount(0)
  await expect(page.locator('.kitchen-ready-group summary').filter({ hasText: /Ready · 1/ })).toBeVisible()

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.getByRole('heading', { name: 'Tickets by station' })).toBeVisible()
  await page.screenshot({ path: 'test-results/kitchen-1280x800.png' })
})
