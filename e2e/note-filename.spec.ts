import { test, expect, VAULT } from './fixtures'

// The New note button files into the selected folder, which is Projects here.
const names = (disk: { list(dir: string): Promise<string[]> }) => disk.list(`${VAULT}/Projects`)

test('a new note\'s filename follows its heading until the user renames it', async ({ app, disk }) => {
  await app.getByTitle('New note in this folder').first().click()
  await app.locator('.cm-content').first().click()
  await app.keyboard.type('# Trip plan')

  // The app picks `untitled-<ts>.md`; once typing pauses it becomes `trip-plan-<ts>.md`.
  await expect.poll(async () => (await names(disk)).some((n) => /^trip-plan-\d{13}\.md$/.test(n))).toBe(true)
  expect((await names(disk)).some((n) => /^untitled-\d{13}\.md$/.test(n))).toBe(false)

  // Later heading edits keep being followed.
  await app.keyboard.type(' 2027')
  await expect.poll(async () => (await names(disk)).some((n) => /^trip-plan-2027-\d{13}\.md$/.test(n))).toBe(true)
})

test('a note the user named is never renamed from its heading', async ({ app, disk }) => {
  await app.getByText('Groceries', { exact: true }).first().click()
  await app.locator('.cm-content').first().click()
  await app.keyboard.press('ControlOrMeta+Home')
  await app.keyboard.press('ArrowRight')
  await app.keyboard.press('ArrowRight')
  await app.keyboard.type('Big ')
  await expect.poll(() => disk.read(`${VAULT}/Groceries.md`)).toContain('# Big Groceries')
  await app.waitForTimeout(1800)
  expect(await disk.exists(`${VAULT}/Groceries.md`)).toBe(true)
})
