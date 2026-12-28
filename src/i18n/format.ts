import { activeLocale } from './index'

type DateInput = Date | string | number

export const formatDate = (date: DateInput, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) =>
  new Intl.DateTimeFormat(activeLocale(), options).format(new Date(date))

export const formatTime = (date: DateInput) => formatDate(date, { hour: 'numeric', minute: '2-digit' })

export const formatDateTime = (date: DateInput) => formatDate(date, { dateStyle: 'medium', timeStyle: 'short' })

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(activeLocale(), options).format(value)

export const formatRelative = (value: number, unit: Intl.RelativeTimeFormatUnit) =>
  new Intl.RelativeTimeFormat(activeLocale(), { numeric: 'auto' }).format(value, unit)

export const compareText = (a: string, b: string, options?: Intl.CollatorOptions) =>
  new Intl.Collator(activeLocale(), options).compare(a, b)

export function formatBytes(bytes: number): string {
  const [value, unit] = bytes < 1024 ? [bytes, 'byte'] : bytes < 1024 ** 2 ? [bytes / 1024, 'kilobyte'] : [bytes / 1024 ** 2, 'megabyte']
  return formatNumber(value, { style: 'unit', unit, unitDisplay: 'short', minimumFractionDigits: unit === 'byte' ? 0 : 1, maximumFractionDigits: 1 })
}

/** A compact duration such as "5m" or "2h", for tight spaces. */
export const formatShortDuration = (value: number, unit: 'minute' | 'hour' | 'day') =>
  formatNumber(value, { style: 'unit', unit, unitDisplay: 'narrow' })

/** Capitalises a relative time that stands on its own ("Yesterday"). */
export const sentenceCase = (text: string) => text.charAt(0).toLocaleUpperCase(activeLocale()) + text.slice(1)
