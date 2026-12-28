// The one list of interface languages. To add one: add a file in ./locales/ and
// an entry here (see docs/i18n.md). `load` is lazy, so only the active one is fetched.
export const LANGUAGES = [
  { code: 'en', load: () => import('./locales/en'), name: 'English', dir: 'ltr' },
  { code: 'fr', load: () => import('./locales/fr'), name: 'Français', dir: 'ltr' },
  { code: 'ar', load: () => import('./locales/ar'), name: 'العربية', dir: 'rtl' },
  { code: 'zh-CN', load: () => import('./locales/zh-CN'), name: '简体中文', dir: 'ltr' },
  { code: 'ja', load: () => import('./locales/ja'), name: '日本語', dir: 'ltr' },
] as const

export const SOURCE_LANGUAGE = 'en'
/** Dev builds only: generated from English to expose untranslated or clipped text. */
export const PSEUDO_LANGUAGE = 'en-XA'
