import type { Decimal } from 'decimal.js'
import { type DayFilled, dayStatus, emptyFilled, missingParts } from './day-entry.ts'
import type { ProductPart } from './product.ts'
import { addDays } from './work-date.ts'

/** Записей нет или они не во всех таблицах. Это не ошибка: день мог быть выходным. */
export interface DayGap { date: string; status: 'empty' | 'partial'; /** Каких таблиц не хватает. */ missing: ProductPart[] }

/** Дни без полных записей, от новых к старым. Сегодняшний ещё заполняют, до первой записи учёта не было. */
export function daysToReview(
  period: { from: string; to: string; today: string; /** Первая запись в системе. */ first: string | null; /** Первая запись Roll PP. */ firstRoll: string | null },
  days: readonly { date: string; filled: DayFilled }[],
): DayGap[] {
  const { from, to, today, first, firstRoll } = period
  if (first === null) return []
  const byDate = new Map(days.map((day) => [day.date, day.filled]))
  const start = first > from ? first : from
  const gaps: DayGap[] = []
  for (let date = to < today ? to : addDays(today, -1); date >= start; date = addDays(date, -1)) {
    const filled = byDate.get(date) ?? emptyFilled
    const status = dayStatus(date, filled, firstRoll)
    if (status !== 'full') gaps.push({ date, status, missing: missingParts(date, filled, firstRoll) })
  }
  return gaps
}

/** Меньше стольких полных дней запаса — мало. Это граница просмотра, а не норма закупки. */
export const LOW_DAYS = 7
/** Сырья хватит меньше чем на LOW_DAYS дней, или остаток уже отрицательный. Ноль без расхода сюда не входит. */
export const isLow = (closing: string, cover: Decimal | null): boolean => closing.startsWith('-') || (cover !== null && cover.lt(LOW_DAYS))
