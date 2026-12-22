import { test, expect } from './fixtures'
import { test as pure, expect as pureExpect } from '@playwright/test'
import { BASE_ENTRIES, TOUR_ENTRIES, shortcutEntries } from '../src/lib/guide/catalog'
import { search } from '../src/lib/guide/match'
import { SHORTCUT_DEFS } from '../src/lib/shortcuts'
import { applyLanguage } from '../src/i18n'

// ── matcher quality (pure, no browser) ──────────────────────────────────────
const ENTRIES = [...TOUR_ENTRIES, ...BASE_ENTRIES, ...shortcutEntries(SHORTCUT_DEFS)]
const top = (q: string) => search(q, ENTRIES, 3).map((e) => e.id)

pure.describe('companion matcher', () => {
  pure.beforeAll(() => applyLanguage('en'))
  const cases: Array<[string, string]> = [
    ['where is the whiteboard', 'canvas'],
    ['draw a diagram', 'canvas'],
    ['dark mode', 'themes'],
    ['how do I back up my notes', 'tour:backup'],
    ['kanban', 'board'],
    ['restore deleted note', 'trash'],
    ['keyboard shortcuts', 'shortcuts'],
    ['calender', 'calendar'], // typo
    ['turn off the creature', 'companion'],
    ['toggle sidebar', 'shortcut:toggleSidebar'],
    ['how do I make a board', 'tour:board'],
    ['turn on the whiteboard', 'tour:whiteboard'],
    ['connect claude desktop', 'tour:claude'],
    ['back up my notes', 'tour:backup'],
  ]
  for (const [q, id] of cases) {
    pure(`"${q}" finds ${id}`, () => pureExpect(top(q)).toContain(id))
  }
  pure('gibberish finds nothing', () => pureExpect(top('zzqx vvkk')).toEqual([]))
})

// ── in the app ───────────────────────────────────────────────────────────────
test('companion points at a control and walks home', async ({ app }) => {
  const creature = app.getByTestId('companion')
  await expect(creature).toBeVisible()
  await app.getByRole('button', { name: 'Ask the Inkwell companion' }).click()
  await app.getByPlaceholder('Where is…? How do I…?').fill('trash')
  await app.keyboard.press('Enter')
  // the ring appears on the real Trash link and the bubble names it
  await expect(app.getByTestId('companion-bubble')).toContainText('Trash')
  const ring = app.locator('[data-guide="nav-trash"]')
  await expect(ring).toBeVisible()
  await app.keyboard.press('Escape')
  await expect(app.getByTestId('companion-bubble')).toHaveCount(0)
})

test('a guided tour walks through steps and advances on real clicks', async ({ app }) => {
  const bubble = app.getByTestId('companion-bubble')
  await app.getByRole('button', { name: 'Ask the Inkwell companion' }).click()
  await app.getByPlaceholder('Where is…? How do I…?').fill('whiteboard')
  await expect(app.getByText('Tour', { exact: true })).toBeVisible()
  await app.keyboard.press('Enter')

  await expect(bubble).toContainText('Open Settings')
  await expect(bubble).toContainText('1/4')
  await app.locator('[data-guide="settings"]').click()

  await expect(bubble).toContainText('Features')
  await app.locator('[data-guide="settings-nav-features"]').click()

  await expect(bubble).toContainText('Switch on Canvas')
  await app.locator('[data-guide="feature-canvas"]').getByRole('switch').click()

  await expect(bubble).toContainText('Open Draw')
  await app.locator('[data-guide="nav-canvas"]').click()

  await expect(bubble).toContainText('All done')
  await app.getByRole('button', { name: 'Close' }).click()
  await expect(bubble).toHaveCount(0)
})

test('tours list shows up with no query, and Next / Back / Esc work', async ({ app }) => {
  const bubble = app.getByTestId('companion-bubble')
  await app.getByRole('button', { name: 'Ask the Inkwell companion' }).click()
  await app.getByTestId('tour-notes').click()
  await expect(bubble).toContainText('New note')
  await app.getByRole('button', { name: 'Skip' }).click()
  await expect(bubble).toContainText('Folders')
  await app.getByTestId('tour-next').click()
  await expect(bubble).toContainText('Find anything')
  await app.getByRole('button', { name: 'Back' }).click()
  await expect(bubble).toContainText('Folders')
  await app.keyboard.press('Escape')
  await expect(bubble).toHaveCount(0)
})

test('a finished tour is ticked in the list', async ({ app }) => {
  await app.getByRole('button', { name: 'Ask the Inkwell companion' }).click()
  await app.getByTestId('tour-notes').click()
  await app.getByRole('button', { name: 'Skip' }).click()
  await app.getByTestId('tour-next').click()
  await app.getByTestId('tour-next').click() // "Done"
  await expect(app.getByTestId('companion-bubble')).toContainText('All done')
  await app.getByRole('button', { name: 'Close' }).click()
  expect(await app.evaluate(() => localStorage.getItem('inkwell-tours-done'))).toContain('tour:notes')
})

test('unknown questions offer to search notes', async ({ app }) => {
  await app.getByRole('button', { name: 'Ask the Inkwell companion' }).click()
  await app.getByPlaceholder('Where is…? How do I…?').fill('zzqx vvkk')
  await expect(app.getByText('Search your notes for')).toBeVisible()
})

test('the companion can be turned off in Settings > Features and stays off', async ({ app, openSettings }) => {
  const page = await openSettings()
  await page.getByRole('button', { name: 'Features' }).click()
  await page.locator('[data-guide="feature-companion"]').getByRole('switch').click()
  await expect(page.getByTestId('companion')).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId('companion')).toHaveCount(0)
})
