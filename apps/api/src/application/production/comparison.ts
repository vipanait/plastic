import {
  checkPeriod, type ComparedKind, comparePeriods, type Comparison, comparisonPeriod, historyOf, type NoComparison, type PeriodChanges,
} from '@plastic/domain'
import type { ProductionUnitOfWork } from './ports.ts'
import { readPeriod, toItem } from './reports.ts'

export interface ComparisonDto {
  from: string
  to: string
  /** Период, с которым сравнили. Пусто, если сравнить нельзя: причина в reason. */
  base: { from: string; to: string } | null
  reason: NoComparison | null
  changes: PeriodChanges | null
}

export const getComparison =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (from: string, to: string, by: Comparison, kind: ComparedKind): Promise<ComparisonDto> => {
    checkPeriod(from, to, today())
    const base = comparisonPeriod({ kind, from, to }, by)
    if (typeof base === 'string') return { from, to, base: null, reason: base, changes: null }
    // Оба периода читаются на один момент: иначе между ними могла бы пройти чужая правка.
    return uow.read(async ({ products, reports }) => {
      const current = await readPeriod(products, reports, from, to)
      const before = await readPeriod(products, reports, base.from, base.to)
      const marks = await reports.marks(base.to)
      const history = historyOf(before.map(({ product }) => ({ product, firstEntry: marks.get(product.id)?.firstEntry ?? null, firstCount: marks.get(product.id)?.firstCount ?? null })))
      return { from, to, base, reason: null, changes: comparePeriods(current.map(toItem), before.map(toItem), base, history) }
    })
  }
