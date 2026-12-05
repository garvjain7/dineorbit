import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 1440, height: 900 } })

test('manager edits sync to a guest and placed orders keep their price', async ({ context }) => {
    const manager = await context.newPage()
    const guest = await context.newPage()
    await Promise.all([manager.goto('/login'), guest.goto('/')])
    await manager.getByLabel('User ID').fill('admin')
    await manager.getByLabel('Password').fill('admin-demo')
    await manager.getByRole('button', { name: 'Sign in' }).click()
    await manager.goto('/manager/menu')

    const itemRow = manager.locator('.owner-dish').filter({ hasText: 'Available' }).first()
    const itemName = (await itemRow.locator('h3').innerText()).trim()
    const guestRow = guest.locator('.guest-dish').filter({ hasText: itemName })
    await expect(guestRow).toBeVisible()

    const oldPriceText = await guestRow.locator('.dish-price').innerText()
    const priceInput = itemRow.locator('input[type="number"]').first()
    const oldPrice = Number(await priceInput.inputValue())
    await priceInput.fill(String(oldPrice + 1))
    await itemRow.getByRole('button', { name: 'Save price' }).click()
    await expect.poll(() => guestRow.locator('.dish-price').innerText(), { timeout: 1000 }).not.toBe(oldPriceText)

    const unavailableButton = itemRow.getByRole('button', { name: 'Mark unavailable' })
    await unavailableButton.click()
    await expect(guestRow.getByRole('button', { name: `${itemName} unavailable` })).toBeDisabled({ timeout: 1000 })
    await itemRow.getByRole('button', { name: 'Mark available' }).click()

    const name = `Generated ${Date.now()}`
    await manager.getByTestId('new-dish-name').fill(name)
    await manager.getByTestId('new-dish-price').fill('2')
    await manager.getByTestId('new-dish-category').selectOption({ index: 0 })
    await manager.getByTestId('new-dish-station').selectOption({ index: 0 })
    await manager.getByTestId('new-dish-prep').fill('4')
    await manager.getByRole('button', { name: 'Add dish' }).click()
    await expect(manager.locator('.owner-dish').filter({ hasText: name })).toBeVisible()
    const newRow = guest.locator('.guest-dish').filter({ hasText: name })
    await expect(newRow.getByRole('button', { name: `Add ${name}` })).toBeEnabled({ timeout: 1000 })
    await newRow.getByRole('button', { name: `Add ${name}` }).click()
    await guest.getByRole('button', { name: 'Review order' }).click()
    await guest.getByRole('button', { name: 'Place order' }).click()
    const ticketColumn = manager.locator('.station-column').filter({ has: manager.getByRole('heading', { name: await manager.getByTestId('new-dish-station').locator('option:checked').innerText() }) })
    await expect(ticketColumn).toContainText(name, { timeout: 2000 })

    const bill = guest.getByTestId('frozen-bill')
    const frozenBill = await bill.innerText()
    await manager.getByTestId('new-dish-name').fill('')
    const newOwnerRow = manager.locator('.owner-dish').filter({ hasText: name })
    await newOwnerRow.getByTestId('menu-price').fill('3')
    await newOwnerRow.getByRole('button', { name: 'Save price' }).click()
    await expect(bill).toHaveText(frozenBill)
})
