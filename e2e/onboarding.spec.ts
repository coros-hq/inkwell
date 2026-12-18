import { test as base, expect } from '@playwright/test'
import { installTauriMock } from './fixtures/tauriMock'
import { VAULT, SEED_FILES } from './fixtures'

base('first-time users see onboarding, then the vault picker', async ({ page }) => {
  await page.addInitScript(installTauriMock, { vaultPath: VAULT, files: SEED_FILES, openVault: false })
  await page.addInitScript(() => { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.removeItem('inkwell-onboarded') } })
  await page.goto('/')
  await expect(page.getByTestId('onboarding')).toBeVisible()
  await expect(page.getByTestId('onboarding-intro')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Write in plain Markdown' })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByRole('heading', { name: 'Plan with boards' })).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { name: 'Write in plain Markdown' })).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { name: 'Plan with boards' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip' }).click()
  await expect(page.getByText('Choose a folder to store your notes')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('onboarding')).toHaveCount(0)
})
