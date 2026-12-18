import { test, expect } from './fixtures'

test('the update card shows live progress through download, install and restart', async ({ app }) => {
  await app.evaluate(() => (window as unknown as { simulateUpdate: () => void }).simulateUpdate())

  const card = app.getByTestId('update-card')
  await expect(card).toHaveAttribute('data-state', 'idle')
  await expect(card).toContainText('Update available')
  await expect(card).toContainText('9.9.9')

  await card.click()
  await expect(card).toHaveAttribute('data-state', 'downloading')
  await expect(card.getByRole('progressbar')).toBeVisible()
  await expect(card).toContainText('Downloading update')
  await expect(card).toContainText(/\d+% · [\d.]+ of 48\.0 MB/)
  // progress actually moves
  const first = Number(await card.getByRole('progressbar').getAttribute('aria-valuenow'))
  await expect.poll(async () => Number(await card.getByRole('progressbar').getAttribute('aria-valuenow'))).toBeGreaterThan(first)

  await expect(card).toHaveAttribute('data-state', 'installing', { timeout: 15_000 })
  await expect(card).toContainText('Installing')
  await expect(card).toHaveAttribute('data-state', 'restarting', { timeout: 10_000 })
  await expect(card).toContainText('Restarting Inkwell')
  await expect(card).toHaveCount(0, { timeout: 10_000 }) // the preview ends cleanly
})
