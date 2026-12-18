import { test, expect } from './fixtures'

test('sections fold away and stay folded after a reload', async ({ app }) => {
  const notesLink = app.locator('[data-guide="nav-notes"]')
  await expect(notesLink).toBeVisible()
  await app.getByRole('button', { name: 'Quick links' }).click()
  await expect(notesLink).toHaveCount(0)
  await app.reload()
  await expect(app.getByRole('button', { name: 'Quick links' })).toHaveAttribute('aria-expanded', 'false')
  await expect(app.locator('[data-guide="nav-notes"]')).toHaveCount(0)
  await app.getByRole('button', { name: 'Quick links' }).click()
  await expect(app.locator('[data-guide="nav-notes"]')).toBeVisible()
})

test('folders collapse to their header and drop zone survives', async ({ app }) => {
  await expect(app.getByText('Groceries', { exact: true }).first()).toBeVisible()
  await app.getByRole('button', { name: 'Folders' }).click()
  await expect(app.getByText('Groceries', { exact: true })).toHaveCount(0)
  await expect(app.getByRole('button', { name: 'Folders' })).toHaveAttribute('aria-expanded', 'false')
  await app.getByRole('button', { name: 'Folders' }).click()
  await expect(app.getByText('Groceries', { exact: true }).first()).toBeVisible()
})

test('the folders list can be dragged taller or shorter, remembered, and reset', async ({ app }) => {
  const handle = app.getByTestId('resize-folders')
  const box = app.locator('[data-nav-list="sidebar"]').locator('xpath=..')
  const before = (await box.boundingBox())!.height

  const hb = (await handle.boundingBox())!
  await app.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await app.mouse.down()
  await app.mouse.move(hb.x + hb.width / 2, hb.y - 90, { steps: 6 })
  await app.mouse.up()
  const after = (await box.boundingBox())!.height
  expect(after).toBeLessThan(before - 40)

  await app.reload()
  const kept = (await app.locator('[data-nav-list="sidebar"]').locator('xpath=..').boundingBox())!.height
  expect(Math.abs(kept - after)).toBeLessThan(3)

  await app.getByTestId('resize-folders').dblclick()
  const reset = (await app.locator('[data-nav-list="sidebar"]').locator('xpath=..').boundingBox())!.height
  expect(reset).toBeGreaterThan(after + 40)
})

test('the resize handle works from the keyboard', async ({ app }) => {
  const box = app.locator('[data-nav-list="sidebar"]').locator('xpath=..')
  const before = (await box.boundingBox())!.height
  await app.getByTestId('resize-folders').focus()
  await app.keyboard.press('ArrowUp')
  await app.keyboard.press('ArrowUp')
  expect((await box.boundingBox())!.height).toBeLessThan(before - 30)
  await app.keyboard.press('Enter') // reset
  expect(Math.abs((await box.boundingBox())!.height - before)).toBeLessThan(3)
})
