import type { Decimal } from 'decimal.js'
import { addDays } from './work-date.ts'

/** Записей нет или они только в одной части. Это не ошибка: день мог быть выходным. */
export type GapStatus = 'empty' | 'lem_only' | 'jenis_only'
export interface DayGap { date: string; status: GapStatus }

/** Дни без записей в обеих частях, от новых к старым. Сегодняшний ещё заполняют, до первой записи учёта не было. */
export function daysToReview(
  period: { from: string; to: string; today: string; /** Первая запись в системе. */ first: string | null },
  days: readonly { date: string; filled: { lem: number; jenis: number } }[],
): DayGap[] {
  const { from, to, today, first } = period
  if (first === null) return []
  const byDate = new Map(days.map((day) => [day.date, day.filled]))
  const start = first > from ? first : from
  const gaps: DayGap[] = []
  for (let date = to < today ? to : addDays(today, -1); date >= start; date = addDays(date, -1)) {
    const { lem, jenis } = byDate.get(date) ?? { lem: 0, jenis: 0 }
    if (lem === 0 || jenis === 0) gaps.push({ date, status: lem > 0 ? 'lem_only' : jenis > 0 ? 'jenis_only' : 'empty' })
  }
  return gaps
}

/** Меньше стольких полных дней запаса — мало. Это граница просмотра, а не норма закупки. */
export const LOW_DAYS = 7
/** Сырья хватит меньше чем на LOW_DAYS дней, или остаток уже отрицательный. Ноль без расхода сюда не входит. */
export const isLow = (closing: string, cover: Decimal | null): boolean => closing.startsWith('-') || (cover !== null && cover.lt(LOW_DAYS))
