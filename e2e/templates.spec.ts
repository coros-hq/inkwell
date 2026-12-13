import { test, expect, VAULT } from './fixtures'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

test('a new note from a template has its date and title filled in', async ({ app }) => {
  await app.getByText('Welcome').first().waitFor()
  await app.keyboard.press('ControlOrMeta+Shift+M')
  const picker = app.getByTestId('template-picker')
  await picker.getByPlaceholder('Find a template...').fill('meeting')
  await app.keyboard.press('ControlOrMeta+Enter')
  await expect(picker).toHaveCount(0)
  await expect(app.locator('.cm-content')).toContainText(`Meeting ${today()}`)
  await expect(app.locator('.cm-content')).not.toContainText('{{')
})

test('a note can be saved as a template', async ({ app, disk }) => {
  await app.getByText('Groceries').first().click()
  await app.locator('.cm-content').waitFor()
  await app.keyboard.press('ControlOrMeta+Shift+M')
  const picker = app.getByTestId('template-picker')
  await picker.getByRole('button', { name: /as a template/ }).click()
  await expect(picker.getByText('Your template')).toBeVisible()
  await expect.poll(() => disk.list(`${VAULT}/Templates`)).toHaveLength(1)
})

test('/template inserts into the open note', async ({ app }) => {
  await app.getByText('Groceries').first().click()
  await app.locator('.cm-content').click()
  await app.keyboard.press('ControlOrMeta+ArrowDown')
  await app.keyboard.press('End')
  await app.keyboard.press('Enter')
  await app.keyboard.press('Enter')
  await app.keyboard.type('/templ')
  await app.getByRole('option', { name: /Template/ }).click()
  await app.getByTestId('template-picker').getByRole('button', { name: /To-do list/ }).click()
  await expect(app.locator('.cm-content')).toContainText('Later')
  await expect(app.locator('.cm-content')).toContainText('milk')
})
