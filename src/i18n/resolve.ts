import { LANGUAGES, SOURCE_LANGUAGE } from './config'

const codes: readonly string[] = LANGUAGES.map((l) => l.code)

/** The best supported language for an OS preference list, or English. */
export function systemLanguage(preferred: readonly string[]): string {
  for (const tag of preferred) {
    const lower = tag.toLowerCase()
    const exact = codes.find((c) => c.toLowerCase() === lower)
    if (exact) return exact
    // Traditional Chinese must not silently become Simplified.
    if (/^zh\b.*\b(hant|tw|hk|mo)\b/.test(lower)) continue
    const base = lower.split('-')[0]
    const match = codes.find((c) => c.toLowerCase().split('-')[0] === base)
    if (match) return match
  }
  return SOURCE_LANGUAGE
}
