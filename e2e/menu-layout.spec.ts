import { expect, test } from '@playwright/test'

test('guest menu and dish sheet fit the 390px mobile layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/menu?tableRef=seat-1-guest')
  await expect(page.getByRole('heading', { name: 'Saffron Table' })).toBeVisible()
  await expect(page.getByText('Table T1')).toBeVisible()
  await page.screenshot({ path: 'test-results/menu-list-390x844.png', fullPage: false })
  await page.getByRole('button', { name: 'View Paneer Makhani' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(page.getByText('Allergens')).toBeVisible()
  await expect(page.getByText('Spice')).toBeVisible()
  await page.screenshot({ path: 'test-results/menu-sheet-390x844.png', fullPage: false })
})
