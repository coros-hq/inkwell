import { test, expect, VAULT } from './fixtures'
import type { Page } from '@playwright/test'

const left = (app: Page) => app.locator('[data-note-pane="left"]')
const right = (app: Page) => app.locator('[data-note-pane="right"]')
async function split(app: Page) {
  await app.getByText('Groceries', { exact: true }).first().click()
  await expect(left(app).locator('.cm-content')).toContainText('milk')
  await app.getByTitle('Split view', { exact: true }).click()
  await expect(right(app).locator('.cm-content')).toContainText('milk')
}
async function append(app: Page, pane: ReturnType<typeof left>, text: string) {
  await pane.locator('.cm-content').click()
  await app.keyboard.press('ControlOrMeta+End')
  await app.keyboard.press('Enter')
  await app.keyboard.type(text)
}

test('two editable notes save separately and navigation targets the active pane', async ({ app, disk }) => {
  await split(app)
  await app.getByText('Welcome', { exact: true }).first().click()
  await expect(right(app).locator('.cm-content')).toContainText('Hello from')
  await expect(left(app).locator('.cm-content')).toContainText('milk')
  await append(app, left(app), 'left edit')
  await append(app, right(app), 'right edit')
  await expect.poll(() => disk.read(`${VAULT}/Groceries.md`)).toContain('left edit')
  await expect.poll(() => disk.read(`${VAULT}/Welcome.md`)).toContain('right edit')
  expect(await disk.read(`${VAULT}/Welcome.md`)).not.toContain('left edit')
  await left(app).getByRole('tab', { name: 'Groceries', exact: true }).click()
  await app.getByText('Alerts', { exact: true }).first().click()
  await expect(left(app).locator('.cm-content')).toContainText('Back up first')
  await expect(right(app).locator('.cm-content')).toContainText('right edit')
})

test('the same note synchronizes while modes and find remain pane-local', async ({ app }) => {
  await split(app)
  await append(app, right(app), 'shared edit')
  await expect(left(app).locator('.cm-content')).toContainText('shared edit')
  await left(app).getByRole('button', { name: 'Reading view', exact: true }).click()
  await expect(left(app).locator('.cm-content')).toHaveCount(0)
  await expect(right(app).locator('.cm-content')).toHaveCount(1)
  await append(app, right(app), 'another edit')
  await expect(left(app)).toContainText('another edit')
  await app.keyboard.press('ControlOrMeta+f')
  await expect(right(app).getByPlaceholder(/find/i)).toBeVisible()
  await expect(left(app).getByPlaceholder(/find/i)).toHaveCount(0)
})

test('maximize, resize, narrow layout and closing a pane retain tabs', async ({ app }) => {
  await split(app)
  await app.getByText('Welcome', { exact: true }).first().click()
  const divider = app.getByRole('separator', { name: 'Resize note panes' })
  await divider.focus()
  await app.keyboard.press('ArrowLeft')
  expect(Number(await divider.getAttribute('aria-valuenow'))).toBeLessThan(50)
  await right(app).getByTitle('Maximize pane').click()
  await expect(left(app)).not.toBeVisible()
  await expect(right(app).locator('.cm-content')).toContainText('Hello from')
  await right(app).getByTitle('Restore split').click()
  await expect(left(app)).toBeVisible()
  await app.setViewportSize({ width: 900, height: 900 })
  await expect(app.getByRole('button', { name: 'Pane 1', exact: true })).toBeVisible()
  await app.getByRole('button', { name: 'Pane 1', exact: true }).click()
  await expect(left(app)).toBeVisible()
  await expect(right(app)).not.toBeVisible()
  await app.setViewportSize({ width: 1440, height: 900 })
  await expect(right(app)).toBeVisible()
  await left(app).getByTitle('Close pane', { exact: true }).click()
  await expect(app.locator('[data-note-pane]')).toHaveCount(1)
  await right(app).getByTitle('Split view', { exact: true }).click()
  await expect(app.locator('[data-note-pane]')).toHaveCount(2)
  await expect(left(app).getByRole('tab', { name: 'Welcome', exact: true })).toBeVisible()
})

test('note and tab menus open to the right without a third pane', async ({ app }) => {
  await app.getByText('Groceries', { exact: true }).first().click({ button: 'right' })
  await app.getByText('Open to the right', { exact: true }).click()
  await expect(right(app).locator('.cm-content')).toContainText('milk')
  await right(app).getByRole('tab', { name: 'Groceries', exact: true }).click({ button: 'right' })
  await app.getByText('Open to the right', { exact: true }).click()
  await expect(app.locator('[data-note-pane]')).toHaveCount(2)
  await right(app).getByRole('button', { name: 'Close Groceries tab' }).click()
  await expect(right(app)).toContainText('Nothing open')
  await expect(left(app)).toBeVisible()
})

test('multi-selected notes open together as tabs', async ({ app }) => {
  // The note list only appears once a note is opened from the sidebar tree.
  await app.getByText('Welcome', { exact: true }).first().click()
  // Then scope to the list: the sidebar tree lists these notes too, with a different menu.
  const list = app.getByTestId('note-list')
  await list.getByText('Welcome', { exact: true }).click()
  await list.getByText('Groceries', { exact: true }).click({ modifiers: ['Meta'] })
  await list.getByText('Groceries', { exact: true }).click({ button: 'right' })
  await app.getByText('Open 2 notes as tabs', { exact: true }).click()
  await expect(left(app).getByRole('tab', { name: 'Welcome', exact: true })).toBeVisible()
  await expect(left(app).getByRole('tab', { name: 'Groceries', exact: true })).toBeVisible()
})

test('template insertion uses the originating pane', async ({ app }) => {
  await split(app)
  await app.getByText('Welcome', { exact: true }).first().click()
  await append(app, right(app), '/template')
  await app.getByRole('option', { name: /Template/ }).click()
  await app.getByTestId('template-picker').getByRole('button', { name: /To-do list/ }).click()
  await expect(right(app).locator('.cm-content')).toContainText('Later')
  await expect(left(app).locator('.cm-content')).not.toContainText('Later')
})

test('chart dialog stays with its originating note after focus changes', async ({ app, disk }) => {
  await split(app)
  await app.getByText('Welcome', { exact: true }).first().click()
  await append(app, right(app), '/chart')
  await app.getByRole('option', { name: /Chart/ }).click()
  await expect(app.getByRole('dialog')).toHaveCount(1)
  await app.evaluate(async () => {
    const path = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/store/useAppStore.ts')!.name
    const { useAppStore } = await import(path)
    useAppStore.getState().focusNotePane('left')
  })
  await expect(left(app)).toHaveAttribute('data-pane-active', 'true')
  await app.getByRole('button', { name: 'Insert Chart', exact: true }).click()
  await expect.poll(() => disk.read(`${VAULT}/Welcome.md`)).toContain('```chart')
  expect(await disk.read(`${VAULT}/Groceries.md`)).not.toContain('```chart')
})

test('tab switches preserve independent cursor and scroll positions', async ({ app }) => {
  await split(app)
  await app.evaluate(async () => {
    const path = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/store/useAppStore.ts')!.name
    const { useAppStore } = await import(path)
    const state = useAppStore.getState()
    state.updateNote(state.notePanes[0].activeNoteId, '# Groceries\n\n' + Array.from({ length: 150 }, (_, i) => `Paragraph ${i}\n`).join('\n'))
  })
  const position = async (pane: ReturnType<typeof left>, set = false) => pane.locator('[data-note-editor]').evaluate(async (el, set) => {
    const path = '/node_modules/@codemirror/view/dist/index.js'
    const { EditorView } = await import(path)
    const view = EditorView.findFromDOM(el.querySelector('.cm-editor'))!
    if (set) { view.dispatch({ selection: { anchor: 600 } }); view.scrollDOM.scrollTop = 700 }
    return { cursor: view.state.selection.main.head, scroll: view.scrollDOM.scrollTop }
  }, set)
  await expect(left(app).locator('.cm-content')).toContainText('Paragraph 0')
  // Read the actual editor via its DOM; verify cursor restoration rather than just content.
  await position(left(app), true)
  const before = await position(left(app))
  await left(app).getByRole('tab', { name: 'Groceries', exact: true }).click()
  await app.getByText('Welcome', { exact: true }).first().click()
  await expect(left(app).locator('.cm-content')).toContainText('Hello from')
  await left(app).getByRole('tab', { name: 'Groceries', exact: true }).click()
  await expect.poll(async () => (await position(left(app))).cursor).toBe(before.cursor)
  await expect.poll(async () => Math.round((await position(left(app))).scroll)).toBe(Math.round(before.scroll))
  expect((await position(right(app))).cursor).not.toBe(before.cursor)
})

test('closing a pane flushes edits and retains workspace across app views', async ({ app, disk }) => {
  await split(app)
  await app.getByText('Welcome', { exact: true }).first().click()
  await append(app, right(app), 'save before closing')
  await right(app).getByTitle('Close pane', { exact: true }).click()
  await expect.poll(() => disk.read(`${VAULT}/Welcome.md`)).toContain('save before closing')
  await app.getByTitle('Split view', { exact: true }).click()
  await app.getByText('Board', { exact: true }).first().click()
  await app.getByText('Notes', { exact: true }).first().click()
  await expect(app.locator('[data-note-pane]')).toHaveCount(2)
  await expect(right(app).locator('.cm-content')).toContainText('milk')
  if (process.env.WORKSPACE_SHOT) await app.screenshot({ path: process.env.WORKSPACE_SHOT })
})

test('deleting a note reconciles both panes and changing vault resets the workspace', async ({ app }) => {
  await split(app)
  await right(app).getByRole('button', { name: 'Delete note', exact: true }).click()
  await app.getByRole('dialog').getByRole('button', { name: /Delete|Move to trash/i }).click()
  await expect(app.getByRole('tab', { name: 'Groceries', exact: true })).toHaveCount(0)
  await app.evaluate(async () => {
    const path = performance.getEntriesByType('resource').find(e => new URL(e.name).pathname === '/src/store/useAppStore.ts')!.name
    const { useAppStore } = await import(path)
    useAppStore.getState().openVault('/home/e2e/other', { notes: [], folders: [], tasks: [], boards: [], boardColumns: [], boardTasks: [] })
  })
  await expect(app.locator('[data-note-pane]')).toHaveCount(1)
  await expect(app.locator('[data-note-pane]')).not.toContainText('Groceries')
})
