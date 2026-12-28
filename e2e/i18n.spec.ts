import { test, expect } from './fixtures'
import { test as pure, expect as pureExpect } from '@playwright/test'
import { applyLanguage, t } from '../src/i18n'
import { formatDate, formatNumber, formatRelative } from '../src/i18n/format'
import { systemLanguage } from '../src/i18n/resolve'

// ── pure, no browser ────────────────────────────────────────────────────────
pure.describe('system default', () => {
  const cases: Array<[string[], string]> = [
    [['fr-CA'], 'fr'],
    [['ar-MA'], 'ar'],
    [['ja-JP'], 'ja'],
    [['zh-Hans-SG'], 'zh-CN'],
    [['de-DE', 'ja'], 'ja'],
    [['de-DE'], 'en'],
    [['zh-TW'], 'en'], // Traditional Chinese must not silently become Simplified
    [['he-IL'], 'en'],
    [[], 'en'],
  ]
  for (const [preferred, expected] of cases) {
    pure(`${preferred.join(', ') || 'nothing'} resolves to ${expected}`, () => pureExpect(systemLanguage(preferred)).toBe(expected))
  }
})

pure.describe('messages and formats', () => {
  pure('Arabic uses all six plural forms', async () => {
    await applyLanguage('ar')
    const words = (count: number) => t('common.wordCount', { count })
    pureExpect(words(0)).toBe('لا كلمات')
    pureExpect(words(1)).toBe('كلمة واحدة')
    pureExpect(words(2)).toBe('كلمتان')
    pureExpect(words(3)).toBe('3 كلمات')
    pureExpect(words(11)).toBe('11 كلمة')
    pureExpect(words(100)).toBe('100 كلمة')
  })

  pure('plurals in the other languages', async () => {
    const expected: Record<string, [string, string]> = {
      en: ['1 word', '2 words'],
      fr: ['1 mot', '2 mots'],
      'zh-CN': ['1 字', '2 字'],
      ja: ['1語', '2語'],
    }
    for (const [code, [one, two]] of Object.entries(expected)) {
      await applyLanguage(code)
      pureExpect([t('common.wordCount', { count: 1 }), t('common.wordCount', { count: 2 })]).toEqual([one, two])
    }
  })

  pure('dates, numbers and relative times follow the language', async () => {
    const date = new Date(2026, 2, 5)
    const expected: Record<string, { date: RegExp; number: RegExp; yesterday: string }> = {
      en: { date: /^March 5, 2026$/, number: /^1,234\.5$/, yesterday: 'yesterday' },
      fr: { date: /^5 mars 2026$/, number: /^1\s234,5$/, yesterday: 'hier' },
      ar: { date: /^5 مارس 2026$/, number: /1.?234.5/, yesterday: 'أمس' },
      'zh-CN': { date: /^2026年3月5日$/, number: /^1,234\.5$/, yesterday: '昨天' },
      ja: { date: /^2026年3月5日$/, number: /^1,234\.5$/, yesterday: '昨日' },
    }
    for (const [code, want] of Object.entries(expected)) {
      await applyLanguage(code)
      pureExpect(formatDate(date, { dateStyle: 'long' })).toMatch(want.date)
      pureExpect(formatNumber(1234.5)).toMatch(want.number)
      pureExpect(formatRelative(-1, 'day')).toBe(want.yesterday)
    }
  })
})

// ── in the app ──────────────────────────────────────────────────────────────
test('switching language applies at once, flips direction and is remembered', async ({ app, openSettings }) => {
  const html = app.locator('html')
  await expect(html).toHaveAttribute('lang', 'en')
  await expect(html).toHaveAttribute('dir', 'ltr')

  const settings = await openSettings()
  await settings.locator('[data-guide="settings-nav-appearance"]').click()
  const picker = settings.getByRole('combobox').first()
  const choose = async (name: string) => {
    await picker.click()
    await settings.getByRole('option', { name, exact: true }).click()
  }

  await choose('العربية')
  await expect(html).toHaveAttribute('dir', 'rtl')
  await expect(html).toHaveAttribute('lang', 'ar')
  await expect(settings.getByRole('heading', { name: 'المظهر' })).toBeVisible()

  await choose('日本語')
  await expect(html).toHaveAttribute('dir', 'ltr')
  await expect(settings.getByRole('heading', { name: '外観' })).toBeVisible()

  await app.reload()
  await expect(html).toHaveAttribute('lang', 'ja')
  await expect(app.getByText('ゴミ箱', { exact: true })).toBeVisible()
})

test.describe('with a French system', () => {
  test.use({ locale: 'fr-FR' })
  test('"System default" follows it', async ({ app }) => {
    await expect(app.locator('html')).toHaveAttribute('lang', 'fr')
    await expect(app.getByText('Corbeille', { exact: true })).toBeVisible()
  })
})

test.describe('right to left', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => localStorage.setItem('inkwell-language', 'ar'))
  })

  test('the sidebar is on the right, the Companion stays on screen and English text stays left to right', async ({ app }) => {
    await app.reload()
    await app.getByText('Welcome', { exact: true }).first().click()
    const sidebar = await app.locator('[data-guide="settings"]').boundingBox()
    const view = app.viewportSize()!
    expect(sidebar!.x).toBeGreaterThan(view.width / 2)
    const creature = await app.getByTestId('companion').boundingBox()
    expect(creature!.x).toBeGreaterThanOrEqual(0)
    expect(creature!.x + creature!.width).toBeLessThan(view.width / 2)
    await expect(app.locator('.inkwell-editor .cm-line', { hasText: 'Hello from the e2e vault.' })).toHaveAttribute('dir', 'ltr')
  })
})
