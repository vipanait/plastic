import { Decimal } from 'decimal.js'
import type { Movement } from './balance.ts'
import type { DayAmounts } from './day-entry.ts'

export interface StockLine {
  /** Остаток накануне. */
  opening: string
  /** Пересчёт за этот день, если он есть: тогда остаток на конец дня равен ему. */
  count: string | null
  /** Движение после этого дня до следующего пересчёта, по возрастанию даты. */
  later: readonly Movement[]
}

const after = (line: StockLine, amounts: DayAmounts) => new Decimal(line.opening).plus(amounts.in).minus(amounts.out)

export const closingBalance = (line: StockLine, amounts: DayAmounts): string => line.count ?? after(line, amounts).toFixed()

/** Правка не меняет остаток ни в этот день, ни потом. */
export const keepsBalance = (line: StockLine, before: DayAmounts, next: DayAmounts): boolean =>
  line.count !== null || after(line, next).eq(after(line, before))

/** Первый день, где остаток из-за правки станет меньше нуля. Правка, которая не ухудшает остаток, разрешена (PRD-7). */
export function firstShortage(date: string, line: StockLine, before: DayAmounts, next: DayAmounts): string | null {
  if (line.count !== null) return null
  let balance = after(line, next)
  // Разница одна и та же во все следующие дни.
  if (balance.gte(after(line, before))) return null
  if (balance.isNegative() && !balance.isZero()) return date
  for (const movement of line.later) {
    balance = balance.plus(movement.in).minus(movement.out)
    if (balance.isNegative() && !balance.isZero()) return movement.date
  }
  return null
}
