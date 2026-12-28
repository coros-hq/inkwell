import { test, expect } from './fixtures'

test('the activity dashboard counts notes and tasks', async ({ app, openSettings }) => {
  // Editing a seeded note; typing is what goes through the store's updateNote.
  await app.getByText('Groceries', { exact: true }).first().click()
  await app.locator('.cm-content').first().click()
  await app.keyboard.type('bread ')

  await app.getByText('Board', { exact: true }).first().click()
  await app.getByRole('button', { name: 'Add task' }).first().click()
  await app.keyboard.type('Ship dashboard')
  await app.keyboard.press('Enter')
  await expect(app.getByText('Ship dashboard')).toBeVisible()
  await app.getByRole('button', { name: 'Cancel' }).click()

  // Drag it from the first column into the green Done column.
  const card = (await app.getByText('Ship dashboard').boundingBox())!
  const done = (await app.getByText('Done', { exact: true }).boundingBox())!
  await app.mouse.move(card.x + 5, card.y + 5)
  await app.mouse.down()
  await app.mouse.move(done.x + 20, done.y + 80, { steps: 15 })
  await app.mouse.up()

  await expect(app.getByText('1 task', { exact: true })).toBeVisible()
  await app.waitForTimeout(200) // dnd-kit swallows the click that follows a drop
  const settings = await openSettings()
  await settings.getByRole('button', { name: 'Activity', exact: true }).click()
  // One note edited and one task finished, today. The seeded notes have no dates.
  await expect(settings.getByTestId('activity-notes')).toContainText('1')
  await expect(settings.getByTestId('activity-tasks')).toContainText('1')
  await expect(settings.getByTestId('activity-days')).toContainText('+1 vs. the previous period')
  // Hovering is enough to read a chart.
  await settings.getByTestId('activity-dashboard').getByRole('button', { name: /: notes 1, tasks / }).hover()
  await expect(settings.getByRole('tooltip')).toContainText('Notes')

  // The last 7 days by default; picking two days in the calendar changes the charts.
  const points = settings.getByTestId('activity-dashboard').getByRole('button', { name: /: notes \d+, tasks \d+/ })
  await expect(points).toHaveCount(7)
  const trigger = settings.getByTestId('activity-dashboard').locator('button[aria-haspopup="dialog"]')
  await trigger.click()
  const calendar = settings.getByRole('dialog', { name: 'Date range' })
  const day = (ago: number) => {
    const d = new Date()
    d.setDate(d.getDate() - ago)
    return calendar.getByRole('button', { name: d.toLocaleDateString('en-US', { dateStyle: 'long' }), exact: true })
  }
  // Picked backwards on purpose.
  await day(0).click()
  await day(13).click()
  await expect(calendar).toBeHidden()
  await expect(points).toHaveCount(14)

  // Escape closes the calendar, not Settings.
  await trigger.click()
  await settings.keyboard.press('Escape')
  await expect(calendar).toBeHidden()
  await expect(settings.getByTestId('settings-page')).toBeVisible()

  // A board line leaves Settings for that board.
  await settings.getByTestId('activity-boards').getByRole('button', { name: /Sprint.*1 of 1 done/ }).click()
  await expect(settings.getByTestId('settings-page')).toBeHidden()
  await expect(settings.getByRole('tab', { name: 'Sprint' })).toBeVisible()
})
