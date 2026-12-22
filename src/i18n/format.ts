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
