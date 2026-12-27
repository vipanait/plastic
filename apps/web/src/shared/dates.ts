import type { Locale } from '@plastic/contracts'

/** Рабочая дата ГГГГ-ММ-ДД — это день на фабрике, поэтому часовой пояс устройства её не сдвигает. */
export const formatDay = (date: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(date))

/** Для узкого экрана: «Kam, 24 Des». Год виден, только если он не нынешний. */
export const formatDayBrief = (date: string, locale: Locale, today: string): string =>
  new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'short', day: 'numeric', month: 'short', ...(date.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }), timeZone: 'UTC',
  }).format(new Date(date))

/** Короткая запись дня: «2 Mar 2026». */
export const formatShortDay = (date: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date))

/** Год виден, только если он не такой, как у рабочей даты рядом. */
export const formatTime = (moment: string, locale: Locale, near = moment): string =>
  new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', ...(moment.slice(0, 4) === near.slice(0, 4) ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(moment))

/** Календарь отдаёт полночь по времени устройства. */
export const toWorkDate = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')

/** «15–21 Des 2026»: общие месяц и год не повторяются. */
export const formatPeriod = (from: string, to: string, locale: Locale): string =>
  new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', { dateStyle: 'medium', timeZone: 'UTC' }).formatRange(new Date(from), new Date(to))
