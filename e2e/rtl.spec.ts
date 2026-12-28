import { test, expect } from './fixtures'

// Arabic and Hebrew lines start at the right edge; English lines stay left to right.
test.describe('right-to-left text', () => {
  test('an Arabic line is right to left and starts at the right edge', async ({ app }) => {
    await app.getByText('Welcome', { exact: true }).first().click()
    const editor = app.locator('.cm-content')
    await expect(editor).toContainText('Hello from the e2e vault.')
    await editor.click()
    await app.keyboard.press('Control+End')
    await app.keyboard.insertText('\n- هذه كلمة **مهمة** ونص\n1. افتح المحرر\n\nThis stays English.\n')

    const arabic = app.locator('.cm-line', { hasText: 'هذه كلمة' })
    await expect(arabic).toHaveAttribute('dir', 'rtl')
    const numbered = app.locator('.cm-line', { hasText: 'افتح المحرر' })
    await expect(numbered).toHaveAttribute('dir', 'rtl')
    await expect(app.locator('.cm-line', { hasText: 'This stays English.' })).not.toHaveAttribute('dir', 'rtl')
    await expect(app.locator('.cm-line', { hasText: 'Hello from the e2e vault.' })).not.toHaveAttribute('dir', 'rtl')

    // The text sits against the right edge of the content, not the left.
    const box = await editor.boundingBox()
    const text = await app.evaluate(() => {
      const line = [...document.querySelectorAll('.cm-line')].find((l) => l.textContent?.includes('افتح المحرر'))!
      const range = document.createRange()
      range.selectNodeContents(line)
      const r = range.getBoundingClientRect()
      return { left: r.left, right: r.right }
    })
    expect(box!.x + box!.width - text.right).toBeLessThan(80)
    expect(text.left - box!.x).toBeGreaterThan(200)
  })
})
