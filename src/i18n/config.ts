// The one list of interface languages. To add one: add an entry here and a
// matching file in ./locales/ (see docs/i18n.md).
export const LANGUAGES = [
  { code: 'en', name: 'English', dir: 'ltr', excalidraw: 'en' },
  { code: 'fr', name: 'Français', dir: 'ltr', excalidraw: 'fr-FR' },
  { code: 'ar', name: 'العربية', dir: 'rtl', excalidraw: 'ar-SA' },
  { code: 'zh-CN', name: '简体中文', dir: 'ltr', excalidraw: 'zh-CN' },
  { code: 'ja', name: '日本語', dir: 'ltr', excalidraw: 'ja-JP' },
] as const

export const SOURCE_LANGUAGE = 'en'
/** Dev builds only: generated from English to expose untranslated or clipped text. */
export const PSEUDO_LANGUAGE = 'en-XA'
