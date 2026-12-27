import type { OutReason, ProductState, Role } from '@plastic/domain'
import type { AuditedAmounts } from './day-ports.ts'

export interface ReportEntry { productId: string; date: string; in: string; returned: string; out: string; outOther: string; outReason: OutReason | null }
export interface ReportCount {
  productId: string
  date: string
  qty: string
  note: string | null
  /** До него у позиции не было ни движения, ни пересчётов: это начальный остаток, а не расхождение склада. */
  isInitial: boolean
}

/** Первые и последние даты позиции: ненулевые записи и действующие пересчёты. */
export interface ProductMarks { firstEntry: string | null; lastEntry: string | null; firstCount: string | null; lastCount: string | null }

export const changeReasons = ['UNUSUALLY_LARGE', 'UNUSUAL_COLUMN', 'NOT_ENOUGH_STOCK', 'PP_PACK_EDITED'] as const
export type ChangeReason = (typeof changeReasons)[number]
export interface ChangeFilter { reason?: ChangeReason | undefined; productId?: string | undefined }
/** Место в списке: сохранение и позиция внутри него. */
export interface ChangeCursor { log: number; position: number }
/** Одна позиция в одном сохранении дня. Записи остаются, даже если число потом исправили. */
export interface FlaggedChange {
  cursor: ChangeCursor
  /** Рабочая дата, а at — когда сохранили. */
  date: string
  at: Date
  by: { name: string; role: Role } | null
  product: Pick<ProductState, 'id' | 'name' | 'unit' | 'kind'>
  /** column пуст, если к причине не относится или в журнале его нет. */
  reasons: { code: ChangeReason; column: 'in' | 'out' | null }[]
  before: AuditedAmounts
  after: AuditedAmounts
}

export interface ReportRepository {
  /** Остаток каждой позиции накануне дня. */
  openings(date: string): Promise<Map<string, string>>
  /** Ненулевые записи по возрастанию даты. */
  entries(from: string, to: string): Promise<ReportEntry[]>
  /** Действующие пересчёты по возрастанию даты. */
  counts(from: string, to: string): Promise<ReportCount[]>
  /** По данным не позже дня. Позиций без записей и пересчётов в ответе нет. */
  marks(date: string): Promise<Map<string, ProductMarks>>
  /** День первой ненулевой записи в системе. */
  firstEntry(): Promise<string | null>
  /** Необычные операции за рабочие даты периода, от новых сохранений к старым. */
  changes(from: string, to: string, filter: ChangeFilter, limit: number, after?: ChangeCursor): Promise<FlaggedChange[]>
  countChanges(from: string, to: string, filter: ChangeFilter): Promise<number>
  /** По названию. */
  changedProducts(from: string, to: string): Promise<{ id: string; name: string }[]>
}
