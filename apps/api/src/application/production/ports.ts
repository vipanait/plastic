import type { Product } from '@plastic/domain'
import type { Actor } from '../access/ports.ts'
import type { StockCountRepository } from './count-ports.ts'
import type { DayRepository } from './day-ports.ts'
import type { ReportRepository } from './report-ports.ts'

export interface ProductionAuditLog {
  record(
    entry: { actor: Actor; entityId: string; before: object | null; after: object } & (
      | { action: 'product.added' | 'product.updated'; entity: 'product' }
      | { action: 'day.saved' | 'day.stage_marked'; entity: 'work_day' }
      | { action: 'count.saved' | 'count.cancelled'; entity: 'stock_count' }
    ),
  ): Promise<void>
}

export interface CatalogueItem {
  product: Product
  /** Есть ненулевые записи или действующие пересчёты. */
  hasEntries: boolean
}

export interface ProductRepository {
  /** Без определённого порядка. */
  list(): Promise<CatalogueItem[]>
  /** Блокирует строку до конца транзакции: пока позицию правят, записей по ней не прибавится. */
  lock(id: string): Promise<CatalogueItem | null>
  /** Остаток по всем записям. */
  balance(id: string): Promise<string>
  nextSortOrder(): Promise<number>
  add(product: Product): Promise<'added' | 'name_taken'>
  /** Сохраняет описание и статус, увеличивает версию на 1. */
  save(product: Product, expectedVersion: number): Promise<'saved' | 'version_conflict' | 'name_taken'>
}

/** Всё внутри work сохраняется целиком или не сохраняется совсем. */
type Work<T> = (tx: { products: ProductRepository; days: DayRepository; counts: StockCountRepository; reports: ReportRepository; audit: ProductionAuditLog }) => Promise<T>
export interface ProductionUnitOfWork {
  run<T>(work: Work<T>): Promise<T>
  /** Только чтение. Все запросы видят данные на один момент, даже если их в это время меняют. */
  read<T>(work: Work<T>): Promise<T>
}
