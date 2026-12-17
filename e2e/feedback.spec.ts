import { test as base, expect, type Page } from '@playwright/test'
import { installTauriMock } from './fixtures/tauriMock'
import { VAULT, SEED_FILES } from './fixtures'

// The shared mock marks the prompt as already answered so it never gets in the
// way of other specs; these tests clear that flag once per browser session
// (sessionStorage survives reload) to simulate a user who hasn't been asked yet.
async function openUnasked(page: Page, { mock = true } = {}) {
  if (mock) await page.addInitScript(installTauriMock, { vaultPath: VAULT, files: SEED_FILES })
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('t')) {
      sessionStorage.setItem('t', '1')
      localStorage.removeItem('inkwell-feedback-asked')
    }
  })
  await page.goto('/')
}

base('feedback prompt blocks the app until answered', async ({ page }) => {
  await openUnasked(page)
  const dialog = page.getByTestId('feedback-dialog')
  await expect(dialog).toBeVisible()

  // Not dismissable by Escape or by clicking the backdrop.
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await page.mouse.click(5, 5)
  await expect(dialog).toBeVisible()
})

base('declining the prompt is remembered', async ({ page }) => {
  await openUnasked(page)
  await page.getByRole('button', { name: 'No thanks' }).click()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Welcome', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
})

base('accepting the prompt opens feedback and is remembered', async ({ page }) => {
  // Init scripts run in order: openUnasked() installs the Tauri mock first, then
  // this wraps its invoke to record what the opener plugin is asked to open.
  await page.addInitScript(installTauriMock, { vaultPath: VAULT, files: SEED_FILES })
  await page.addInitScript(() => {
    const internals = (window as any).__TAURI_INTERNALS__
    const real = internals.invoke
    ;(window as any).__opened = []
    internals.invoke = (cmd: string, args: any, opts: any) => {
      if (cmd === 'plugin:opener|open_url') { (window as any).__opened.push(args.url); return Promise.resolve(null) }
      return real(cmd, args, opts)
    }
  })
  await openUnasked(page, { mock: false })
  await page.getByRole('button', { name: 'Share feedback' }).click()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
  // The opener plugin is lazy-imported, so the call lands a tick after the click.
  await expect.poll(() => page.evaluate(() => (window as any).__opened))
    .toEqual(['https://inkwell-website-five.vercel.app/#feedback'])
  await page.reload()
  await expect(page.getByText('Welcome', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
  // Agreeing is permanent: even a long-expired 24h timer doesn't bring it back.
  await page.evaluate(() => localStorage.setItem('inkwell-feedback-asked', String(Date.now() - 30 * 24 * 3600 * 1000)))
  await page.reload()
  await expect(page.getByText('Welcome', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
})

base('first-time users in onboarding are never asked', async ({ page }) => {
  await page.addInitScript(installTauriMock, { vaultPath: VAULT, files: SEED_FILES, openVault: false })
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('t')) {
      sessionStorage.setItem('t', '1')
      localStorage.removeItem('inkwell-onboarded')
      localStorage.removeItem('inkwell-feedback-asked')
    }
  })
  await page.goto('/')
  await expect(page.getByTestId('onboarding')).toBeVisible()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByText('Choose a folder to store your notes')).toBeVisible()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
  // Next launch, with a vault open: still not asked.
  expect(await page.evaluate(() => Number(localStorage.getItem('inkwell-feedback-asked')))).toBeGreaterThan(0)
})

base('focus starts on the primary action and stays inside the prompt', async ({ page }) => {
  await openUnasked(page)
  await expect(page.getByTestId('feedback-dialog')).toBeVisible()
  // Focus is trapped inside the dialog and starts on the primary action.
  await expect(page.getByRole('button', { name: 'Share feedback' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('[data-testid="feedback-dialog"]'))).toBe(true)
})

base('the prompt comes back after 24 hours, not before', async ({ page }) => {
  await page.addInitScript(installTauriMock, { vaultPath: VAULT, files: SEED_FILES })
  // The mock stamps "now" on every load; re-apply the age under test after it.
  await page.addInitScript(() => {
    const hours = Number(sessionStorage.getItem('ago') ?? 23)
    localStorage.setItem('inkwell-feedback-asked', String(Date.now() - hours * 3600 * 1000))
  })
  await page.goto('/')
  await expect(page.getByText('Welcome', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
  await page.evaluate(() => sessionStorage.setItem('ago', '25'))
  await page.reload()
  await expect(page.getByTestId('feedback-dialog')).toBeVisible()
})

base('a legacy "true" flag is migrated, not re-prompted', async ({ page }) => {
  await page.addInitScript(installTauriMock, { vaultPath: VAULT, files: SEED_FILES })
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('t')) {
      sessionStorage.setItem('t', '1')
      localStorage.setItem('inkwell-feedback-asked', 'true')
    }
  })
  await page.goto('/')
  await expect(page.getByText('Welcome', { exact: true }).first()).toBeVisible()
  await expect(page.getByTestId('feedback-dialog')).toHaveCount(0)
  expect(await page.evaluate(() => Number(localStorage.getItem('inkwell-feedback-asked')))).toBeGreaterThan(1e12)
})
