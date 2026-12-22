import IntlMessageFormat from 'intl-messageformat'
import { create } from 'zustand'
import { LANGUAGES, PSEUDO_LANGUAGE, SOURCE_LANGUAGE } from './config'
import { pseudoMessage } from './pseudo'
import { systemLanguage } from './resolve'
import type en from './locales/en'

export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
type Values = Record<string, string | number>

export const LANGUAGE_KEY = 'inkwell-language'
export const SYSTEM = 'system'

let messages: Partial<Messages> = {}
let pseudo = false
const cache = new Map<MessageKey, IntlMessageFormat>()

/** `setting` is what the user picked; `locale` is what it resolves to. */
export const useI18n = create(() => ({ setting: SYSTEM as string, locale: SOURCE_LANGUAGE as string }))

/** The tag to hand to `Intl`. */
export const activeLocale = () => (pseudo ? SOURCE_LANGUAGE : useI18n.getState().locale)

export function t(key: MessageKey, values?: Values): string {
  const message = messages[key]
  if (message === undefined) return key
  let format = cache.get(key)
  if (!format) {
    format = pseudo ? pseudoMessage(message) : new IntlMessageFormat(message, activeLocale(), undefined, { ignoreTag: true })
    cache.set(key, format)
  }
  try {
    return String(format.format(values))
  } catch (e) {
    console.error(`[inkwell] message "${key}" could not be formatted`, e)
    return message // a wrong variable must never take the app down
  }
}

export function languageSetting(): string {
  try { return localStorage.getItem(LANGUAGE_KEY) || SYSTEM } catch { return SYSTEM }
}

function resolve(setting: string): string {
  if (import.meta.env?.DEV && setting === PSEUDO_LANGUAGE) return setting
  if (LANGUAGES.some((l) => l.code === setting)) return setting
  return systemLanguage(navigator.languages)
}

let latest = 0

/** Loads the language a setting stands for and puts it on the document. */
export async function applyLanguage(setting = languageSetting()) {
  const request = ++latest
  const locale = resolve(setting)
  const isPseudo = locale === PSEUDO_LANGUAGE
  const code = isPseudo ? SOURCE_LANGUAGE : locale
  const loaded = await LANGUAGES.find((l) => l.code === code)!.load()
  if (request !== latest) return // a newer choice won
  messages = loaded.default
  pseudo = isPseudo
  cache.clear()
  if (typeof document !== 'undefined') { // absent when specs import app modules into Node
    document.documentElement.lang = locale
    document.documentElement.dir = LANGUAGES.find((l) => l.code === locale)?.dir ?? 'ltr'
  }
  useI18n.setState({ setting, locale })
}

export async function setLanguage(setting: string) {
  try { localStorage.setItem(LANGUAGE_KEY, setting) } catch { /* storage unavailable */ }
  await applyLanguage(setting)
}

/** Follows changes made in another window, and OS language changes on "System default". */
export function watchLanguage() {
  window.addEventListener('storage', (e) => { if (e.key === LANGUAGE_KEY) void applyLanguage() })
  window.addEventListener('languagechange', () => void applyLanguage())
}

/** For a sentence with elements inside it: each `{name}` in the message is replaced by a node. */
export function tParts<T>(key: MessageKey, nodes: Record<string, T>, values?: Values): (string | T)[] {
  const marks = Object.fromEntries(Object.keys(nodes).map((name) => [name, `\u0000${name}\u0000`]))
  return t(key, { ...values, ...marks })
    .split('\u0000')
    .map((part, i) => (i % 2 ? nodes[part] : part))
}

export const isRtl = () => typeof document !== 'undefined' && document.documentElement.dir === 'rtl'

/** The arrow key as it reads in the current direction: in RTL, "left" means forward. */
export const logicalKey = (key: string) =>
  !isRtl() ? key : key === 'ArrowLeft' ? 'ArrowRight' : key === 'ArrowRight' ? 'ArrowLeft' : key
