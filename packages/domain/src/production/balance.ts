import { Decimal } from 'decimal.js'

export interface Movement { date: string; in: string; out: string }
export interface StockCount { date: string; qty: string }

/**
 * Остаток на конец дня: последний пересчёт не позже даты и движение после него (PRD-6).
 * Та же формула есть в SQL для списков, обе проверяются примерами test-data/balance.json. Даты в виде ГГГГ-ММ-ДД.
 */
export function balanceAt(date: string, counts: readonly StockCount[], movements: readonly Movement[]): Decimal {
  const base = counts.filter((count) => count.date <= date).reduce<StockCount | null>((last, count) => (last && last.date > count.date ? last : count), null)
  return movements
    .filter((movement) => movement.date <= date && (!base || movement.date > base.date))
    .reduce((balance, movement) => balance.plus(movement.in).minus(movement.out), new Decimal(base?.qty ?? 0))
}
