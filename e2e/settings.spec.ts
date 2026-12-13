import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme)

test.describe('settings page', () => {
  test('opens as a page in the app window, not a separate window', async ({ app, context, openSettings }) => {
    await openSettings()
    expect(context.pages()).toHaveLength(1)
    await expect(app.getByRole('dialog')).toHaveCount(0)
    await expect(app.getByRole('button', { name: 'Appearance' })).toBeVisible()
    // The page replaces the notes UI while it is open.
    await expect(app.getByText('Groceries')).toHaveCount(0)
  })

  test('does not offer a Team section', async ({ app, openSettings }) => {
    await openSettings()
    await expect(app.getByRole('button', { name: 'Claude' })).toBeVisible()
    await expect(app.getByRole('button', { name: 'About' })).toBeVisible()
    await expect(app.getByRole('button', { name: 'Team' })).toHaveCount(0)
  })

  test('picking a theme applies it immediately', async ({ app, openSettings }) => {
    await openSettings()
    const before = await theme(app)
    await app.getByTitle('Parchment').click()
    await expect.poll(() => theme(app)).toBe('parchment')
    expect(before).not.toBe('parchment')
  })

  test('"Back to app" returns to the notes', async ({ app, openSettings }) => {
    await openSettings()
    await app.getByRole('button', { name: 'Back to app' }).click()
    await expect(app.getByTestId('settings-page')).toHaveCount(0)
    await app.getByText('Groceries', { exact: true }).first().click()
    await expect(app.locator('.cm-content')).toContainText('milk')
  })

  test('Escape closes the page, and it can be reopened', async ({ app, openSettings }) => {
    await openSettings()
    await app.keyboard.press('Escape')
    await expect(app.getByTestId('settings-page')).toHaveCount(0)
    await openSettings()
    await expect(app.getByRole('button', { name: 'Themes' })).toBeVisible()
  })

  test('"Share vault" opens the share dialog', async ({ app, openSettings }) => {
    await openSettings()
    await app.getByRole('button', { name: 'Vaults' }).click()
    await app.getByRole('button', { name: 'Share vault' }).first().click()
    await expect(app.getByRole('dialog')).toBeVisible()
  })
})

test.describe('settings page on Windows', () => {
  test.use({ platform: 'Win32' })

  test('keeps the single app titlebar above the page', async ({ app, openSettings }) => {
    await openSettings()
    await expect(app.getByTestId('titlebar')).toHaveCount(1)
    await expect(app.getByTestId('settings-page')).toBeVisible()
  })
})
