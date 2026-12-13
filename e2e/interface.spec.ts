import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

async function openInterface(app: Page) {
  await app.getByText('Settings', { exact: true }).first().click()
  await app.getByTestId('settings-page').getByRole('button', { name: 'Interface' }).click()
}
const back = (app: Page) => app.getByRole('button', { name: 'Back to app' }).click()
const width = async (app: Page, selector: string) => Math.round((await app.locator(selector).boundingBox())!.width)

test('the Mail preset restyles the app and survives a reload', async ({ app }) => {
  await expect(app.getByTestId('large-new-note')).toHaveCount(0)
  await openInterface(app)
  await app.getByRole('button', { name: 'Mail', exact: true }).click()
  await back(app)

  await expect(app.locator('.ui-floating')).toBeVisible()
  await expect(app.getByTestId('large-new-note')).toBeVisible()
  await expect(app.getByTestId('note-color-bar').first()).toBeVisible()
  expect(await width(app, '[data-testid="note-list"]')).toBe(320)

  await app.reload()
  await expect(app.getByTestId('large-new-note')).toBeVisible()
})

test('a customised look can be saved, re-applied and deleted', async ({ app }) => {
  await openInterface(app)
  const settings = app.getByTestId('settings-page')
  await settings.getByRole('group', { name: 'Sidebar position' }).getByRole('button', { name: 'Right' }).click()
  await settings.getByRole('switch', { name: 'Large New note button' }).click()
  await settings.getByRole('textbox', { name: 'Template name' }).fill('Mine')
  await settings.getByRole('button', { name: 'Save as template' }).click()
  const mine = settings.getByRole('button', { name: 'Mine', exact: true })
  await expect(mine).toHaveAttribute('aria-pressed', 'true')

  await settings.getByRole('button', { name: 'Classic', exact: true }).click()
  await expect(mine).toHaveAttribute('aria-pressed', 'false')
  await mine.click()
  await back(app)
  const sidebar = (await app.locator('.ui-sidebar').boundingBox())!
  const list = (await app.getByTestId('note-list').boundingBox())!
  expect(sidebar.x).toBeGreaterThan(list.x)

  await app.reload()
  await openInterface(app)
  await app.getByRole('button', { name: 'Delete template Mine' }).click()
  await expect(app.getByRole('button', { name: 'Mine', exact: true })).toHaveCount(0)
})

test('the sidebar and note list can be hidden', async ({ app }) => {
  await openInterface(app)
  await app.getByRole('switch', { name: 'Show sidebar' }).click()
  await app.getByRole('group', { name: 'Open notes as' }).getByRole('button', { name: 'Tabs' }).click()
  await back(app)
  await expect(app.locator('.ui-sidebar')).toHaveCount(0)
  await expect(app.getByTestId('note-list')).toHaveCount(0)
})
