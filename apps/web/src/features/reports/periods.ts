import { addDays, isWorkDate } from '@plastic/domain'

/** Месяц в виде ГГГГ-ММ. */
export const monthOf = (date: string): string => date.slice(0, 7)

export function shiftMonth(month: string, by: number): string {
  const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + by
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/** Весь месяц, но не позже сегодняшнего дня. */
export function monthPeriod(month: string, today: string): { from: string; to: string } {
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1)
  return { from: `${month}-01`, to: last > today ? today : last }
}

/** Делит период на части по месяцам: у каждой свой лист в файле. */
export function splitByMonths(from: string, to: string): { month: string; from: string; to: string }[] {
  const parts = []
  for (let month = monthOf(from); month <= monthOf(to); month = shiftMonth(month, 1)) {
    const whole = monthPeriod(month, to)
    parts.push({ month, from: whole.from < from ? from : whole.from, to: whole.to })
  }
  return parts
}

export function datesBetween(from: string, to: string): string[] {
  const dates = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
}

export const MAX_PERIOD_DAYS = 366
/** Период отчёта и выгрузки: по порядку, не позже сегодняшнего дня и не длиннее года. */
export const isPeriod = (from: string, to: string, today: string): boolean =>
  [from, to].every((date) => isWorkDate(date) && date >= '2000-01-01') && from <= to && to <= today && addDays(from, MAX_PERIOD_DAYS) > to

export const periodKinds = ['day', 'week', 'month', 'range'] as const
export type PeriodKind = (typeof periodKinds)[number]
/** Что выбрано в адресе страницы. */
export interface PeriodQuery { kind: PeriodKind; date?: string | undefined; from?: string | undefined; to?: string | undefined }
/** Без периода в адресе — текущий месяц, а с одной датой — этот день. */
export function periodQuery(query: Record<string, unknown>): PeriodQuery {
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined)
  return { kind: periodKinds.find((kind) => kind === query.period) ?? (text(query.date) ? 'day' : 'month'), date: text(query.date), from: text(query.from), to: text(query.to) }
}
/** date — выбранный день, от него считаются неделя и месяц. */
export interface Period { kind: PeriodKind; date: string; from: string; to: string }

/** Есть ли в периоде дни этого месяца. */
export const inPeriod = (month: string, { from, to }: { from: string; to: string }): boolean => month >= monthOf(from) && month <= monthOf(to)

const WEEK = 7
/** Неверный или будущий период в адресе заменяется сегодняшним днём. */
export function periodOf(query: PeriodQuery, today: string): Period {
  if (query.kind === 'range' && query.from && query.to && isPeriod(query.from, query.to, today)) return { kind: 'range', date: query.to, from: query.from, to: query.to }
  const date = query.date && isPeriod(query.date, query.date, today) ? query.date : today
  if (query.kind === 'week') return { kind: 'week', date, from: addDays(date, 1 - WEEK), to: date }
  if (query.kind === 'month') return { kind: 'month', date, ...monthPeriod(monthOf(date), today) }
  return { kind: query.kind, date, from: date, to: date }
}

/** День, который откроет соседний период. Вперёд — не дальше сегодняшнего. */
export function neighbour({ kind, date }: Period, by: 1 | -1, today: string): string {
  if (kind === 'month') return monthPeriod(shiftMonth(monthOf(date), by), today).to
  const next = addDays(date, by * (kind === 'week' ? WEEK : 1))
  return next > today ? today : next
}

const ONE_REQUEST_DAYS = 31
/** Таблица по дням: короткий период целиком, длинный — по месяцам. */
export const gridParts = (from: string, to: string): { month: string; from: string; to: string }[] =>
  (datesBetween(from, to).length <= ONE_REQUEST_DAYS ? [{ month: monthOf(from), from, to }] : splitByMonths(from, to))
