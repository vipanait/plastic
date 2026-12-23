import type { Product } from '@plastic/domain'
import type { Actor } from '../access/ports.ts'
import type { DayRepository } from './day-ports.ts'

export type ProductionAuditAction = 'product.added' | 'product.updated'

export interface ProductionAuditLog {
  record(entry: { actor: Actor; action: ProductionAuditAction; entity: 'product'; entityId: string; before: object | null; after: object }): Promise<void>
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
export interface ProductionUnitOfWork {
  run<T>(work: (tx: { products: ProductRepository; days: DayRepository; audit: ProductionAuditLog }) => Promise<T>): Promise<T>
}
