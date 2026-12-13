import { test, expect, VAULT } from './fixtures'
import type { Page } from '@playwright/test'

const svg = (label: string, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="${fill}"/><text x="40" y="190" font-size="60" fill="white">${label}</text></svg>`

async function noteWithImages(app: Page) {
  await app.getByText('Groceries', { exact: true }).first().click()
  await app.evaluate(
    ([vault, one, two]) => {
      ;(window as any).__e2e.write(`${vault}/one.svg`, one)
      ;(window as any).__e2e.write(`${vault}/two.svg`, two)
    },
    [VAULT, svg('One', '#357'), svg('Two', '#753')],
  )
  await app.locator('.cm-content').click()
  await app.keyboard.press('Meta+ArrowDown')
  await app.keyboard.insertText('\n![First](one.svg)\n\n![Second](two.svg)\n\nend')
}

test('an image previews in the editor and opens in a zoomable viewer', async ({ app }) => {
  await noteWithImages(app)
  const preview = app.locator('.cm-content img[alt="First"]')
  await expect(preview).toBeVisible()
  await preview.click()

  const viewer = app.getByRole('dialog')
  await expect(viewer.getByRole('img', { name: 'First' })).toBeVisible()
  const zoom = viewer.getByRole('button', { name: 'Zoom level' })
  await expect(zoom).toHaveText('100%')
  await zoom.click()
  await viewer.getByRole('button', { name: '200%' }).click()
  await expect(zoom).toHaveText('200%')
  await app.keyboard.press('-')
  await expect(zoom).toHaveText('160%')

  // Moving to another image resets the zoom.
  await viewer.getByRole('button', { name: 'Next image' }).click()
  await expect(viewer.getByRole('img', { name: 'Second' })).toBeVisible()
  await expect(zoom).toHaveText('100%')
  await viewer.getByRole('button', { name: 'Show First' }).click()
  await expect(viewer.getByRole('img', { name: 'First' })).toBeVisible()

  await app.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
})

test('images open from the reading view too', async ({ app }) => {
  await noteWithImages(app)
  await app.getByRole('button', { name: 'Reading view' }).click()
  await app.getByRole('img', { name: 'Second' }).click()
  await expect(app.getByRole('dialog').getByRole('img', { name: 'Second' })).toBeVisible()
})
