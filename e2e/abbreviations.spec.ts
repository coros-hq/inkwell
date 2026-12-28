import { test, expect } from './fixtures'

// 20:00 on Jan 31 in Los Angeles is already Feb 1 in UTC.
test.use({ timezoneId: 'America/Los_Angeles' })

async function typeAbbreviation(app: import('@playwright/test').Page, text: string) {
  await app.getByText('Groceries').first().click()
  await app.locator('.cm-content').click()
  await app.keyboard.press('ControlOrMeta+ArrowDown')
  await app.keyboard.press('End')
  await app.keyboard.press('Enter')
  await app.keyboard.type(text)
}

test.describe('date abbreviations use the local date', () => {
  test('nextmonth on Jan 31 gives the last day of February', async ({ app }) => {
    await app.clock.setFixedTime(new Date('2027-01-31T20:00:00-08:00'))
    await typeAbbreviation(app, ':nextmonth')
    await expect(app.locator('.cm-content')).toContainText('2027-02-28')
    await expect(app.locator('.cm-content')).not.toContainText('2027-03')
  })

  test('today, tomorrow and nextweek follow the local day near midnight', async ({ app }) => {
    await app.clock.setFixedTime(new Date('2027-01-31T20:00:00-08:00'))
    await typeAbbreviation(app, ':today')
    await app.keyboard.type(' :tomorrow')
    await app.keyboard.type(' :nextweek')
    await expect(app.locator('.cm-content')).toContainText('2027-01-31 2027-02-01 2027-02-07')
  })
})
