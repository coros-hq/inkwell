import { test, expect, VAULT } from './fixtures'

test('several files can be uploaded at once, with progress', async ({ app, disk }) => {
  await app.getByText('Groceries', { exact: true }).first().click()
  await app.locator('.cm-content').click()
  await app.evaluate(() => {
    const e2e = (window as any).__e2e
    e2e.write('/home/e2e/Pictures/a.png', 'a')
    e2e.write('/home/e2e/Pictures/b.pdf', 'b')
    // The third one doesn't exist: it must not stop the others.
    e2e.setDialogPath(['/home/e2e/Pictures/a.png', '/home/e2e/Pictures/b.pdf', '/home/e2e/Pictures/gone.png'])
  })
  await app.getByTitle('Upload image from computer').click()

  const status = app.getByRole('status').filter({ hasText: 'Uploaded' })
  await expect(status).toContainText('Uploaded 2 of 3 files')
  await expect(status).toContainText('Failed: gone.png')
  await expect(app.getByRole('progressbar', { name: 'Upload progress' })).toHaveAttribute('aria-valuenow', '100')

  expect(await disk.list(`${VAULT}/attachments`)).toEqual(expect.arrayContaining(['a.png', 'b.pdf']))
  await expect.poll(() => disk.read(`${VAULT}/Groceries.md`)).toContain('![[attachments/a.png|a.png|1]]\n![[attachments/b.pdf|b.pdf|1]]')
})
