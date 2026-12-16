import { test, expect, VAULT } from './fixtures'

const LOG = '/home/e2e/Documents/mcp-activity.jsonl'
const call = (tool: string, label: string, extra: object = {}) =>
  JSON.stringify({ at: Date.now(), tool, request: 'Tidy the shopping list', label, kind: 'note', target: `${VAULT}/${label}.md`, vault: VAULT, ok: true, ...extra })

test('Claude tool calls are listed in the sidebar, open their note and can be cleared', async ({ app, disk }) => {
  await app.getByText('Welcome', { exact: true }).first().waitFor()
  const section = app.getByTestId('claude-activity')
  await expect(section).toHaveCount(0)

  const lines = [call('read_note', 'Groceries'), call('update_note', 'Gone', { ok: false }), 'not json'].join('\n')
  await app.evaluate(([path, text]) => (window as any).__e2e.write(path, text), [LOG, lines])
  await app.evaluate(() => window.dispatchEvent(new Event('focus')))

  await expect(section.getByText('Tidy the shopping list')).toBeVisible()
  // A call that just happened shows Claude at work.
  await expect(section.getByText('working')).toBeVisible()
  await expect(section.locator('svg').first()).toHaveCSS('animation-name', 'claude-working')
  await expect(section.getByRole('button', { name: "Couldn't update Gone" })).toBeDisabled()
  await section.getByRole('button', { name: 'Read Groceries' }).click()
  await expect(app.locator('.cm-content')).toContainText('milk')

  await section.getByRole('button', { name: 'Clear' }).click()
  await expect(section).toHaveCount(0)
  expect(await disk.read(LOG)).toBe('')
})
