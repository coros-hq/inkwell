import { test, expect } from './fixtures'

for (const theme of ['midnight', 'catppuccin_latte']) {
for (const panelStyle of ['flat', 'floating']) {
  test(`Board and Brainstorm respect blur in ${panelStyle} layout with ${theme}`, async ({ app }) => {
    await app.evaluate(({ style, theme }) => {
      localStorage.setItem('inkwell-theme', theme)
      localStorage.setItem('inkwell-ui', JSON.stringify({ panelStyle: style }))
      localStorage.setItem('inkwell-body-glass', 'true')
      localStorage.setItem('inkwell-glass-opacity', '70')
      localStorage.setItem('inkwell-brainstorm-enabled', 'true')
    }, { style: panelStyle, theme })
    await app.reload()

    for (const name of ['Board', 'Brainstorm']) {
      await app.getByText(name, { exact: true }).first().click()
      const surface = app.locator('.glass-card')
      await expect(surface).toBeVisible()
      // Check the entire backdrop chain, not just the translucent child.
      const backgrounds = await surface.evaluate((el) => {
        const values = []
        for (let node: Element | null = el; node; node = node.parentElement) {
          values.push(getComputedStyle(node).backgroundColor)
        }
        return values
      })
      for (const background of backgrounds) {
        expect(background, `${name} backdrop must be translucent`).toMatch(/(?:rgba\([^)]*,\s*0(?:\.\d+)?\)|\/\s*0(?:\.\d+)?\s*\))/)
      }
    }

    await app.evaluate(() => localStorage.setItem('inkwell-body-glass', 'false'))
    await app.reload()
    for (const name of ['Board', 'Brainstorm']) {
      await app.getByText(name, { exact: true }).first().click()
      await expect(app.locator('.glass-card')).toHaveCount(0)
    }
  })
}
}
