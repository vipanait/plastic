import { ProductionError } from './errors.ts'

/** Рабочая дата — строка ГГГГ-ММ-ДД. Такие строки сравниваются как даты. */
const pattern = /^\d{4}-\d{2}-\d{2}$/

/** Сколько дней открыто работнику вместе с сегодняшним (PRD-8). */
export const WORKER_DAYS = 7

export const isWorkDate = (raw: string): boolean =>
  pattern.test(raw) && !Number.isNaN(Date.parse(raw)) && new Date(raw).toISOString().startsWith(raw)

export function addDays(date: string, days: number): string {
  const next = new Date(date)
  next.setUTCDate(next.getUTCDate() + days)
  return next.toISOString().slice(0, 10)
}

/** Сегодняшний день на фабрике, а не на устройстве или сервере. */
export function factoryToday(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const part = (type: string) => parts.find((item) => item.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** limited — человеку открыты только последние дни. null — открыт любой прошедший день. */
export const firstOpenDay = (today: string, limited: boolean): string | null => (limited ? addDays(today, 1 - WORKER_DAYS) : null)

export function checkDayOpen(date: string, today: string, limited: boolean): void {
  if (date > today) throw new ProductionError('DATE_IN_FUTURE')
  const first = firstOpenDay(today, limited)
  if (first && date < first) throw new ProductionError('DAY_CLOSED')
}
