import { test, expect, VAULT } from './fixtures'

test('inserts an editable badge and renders it in reading view', async ({ app, disk }) => {
  await app.getByText('Groceries', { exact: true }).first().click()
  const editor = app.locator('.cm-content')
  await expect(editor).toContainText('milk')
  await editor.click()
  await app.keyboard.press('ControlOrMeta+End')
  await app.keyboard.press('Enter')
  await app.keyboard.type('/badge')
  await app.getByRole('option').filter({ hasText: 'Colored label or status pill' }).click()
  await app.getByRole('option').filter({ hasText: 'Green' }).click()
  await app.keyboard.type('Ready')
  await expect(editor.locator('.badge-green')).toHaveText('Ready')
  await expect.poll(() => disk.read(`${VAULT}/Groceries.md`)).toContain('<span class="badge-green">Ready</span>')

  await app.getByRole('button', { name: 'Reading view' }).click()
  await expect(app.locator('.badge-green')).toHaveText('Ready')
})

for (const prefix of ['### Brand & Theme Variants ', 'Status:']) {
  test(`opens badge menu after ${JSON.stringify(prefix)}`, async ({ app, disk }) => {
    await app.getByText('Groceries', { exact: true }).first().click()
    const editor = app.locator('.cm-content')
    await expect(editor).toContainText('milk')
    await editor.click()
    await app.keyboard.press('ControlOrMeta+End')
    await app.keyboard.press('Enter')
    await app.keyboard.type(`${prefix}/badge`)
    const option = app.getByRole('option').filter({ hasText: 'Colored label or status pill' })
    await expect(option).toBeVisible({ timeout: 3000 })
    await option.click()
    await app.getByRole('option').filter({ hasText: 'Blue' }).click()
    await app.keyboard.type('Done')
    await expect.poll(() => disk.read(`${VAULT}/Groceries.md`)).toContain(`${prefix}<span class="badge-blue">Done</span>`)
  })
}
