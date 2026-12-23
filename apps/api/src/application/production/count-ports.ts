import type { Role } from '@plastic/domain'

export interface StockCountState {
  id: string
  productId: string
  date: string
  qty: string
  note: string | null
  source: 'person' | 'import'
  version: number
}

/** Так пересчёт записан в журнале. */
export interface AuditedCount { product_id: string; date: string; qty: string; note: string | null }

export interface CountRecord {
  at: Date
  by: { name: string; role: Role }
  cancelled: boolean
  before: AuditedCount | null
  after: AuditedCount
  /** Нынешнее название позиции. */
  name: string
}

export interface StockCountRepository {
  /** Остаток на конец дня без пересчёта этого дня. */
  expected(productId: string, date: string): Promise<string>
  /** Действующий пересчёт позиции за день. */
  find(productId: string, date: string): Promise<StockCountState | null>
  findById(id: string): Promise<StockCountState | null>
  add(count: StockCountState, memberId: string): Promise<void>
  /** Правка человека делает пересчёт из Excel его пересчётом. */
  save(count: StockCountState): Promise<void>
  cancel(id: string, version: number): Promise<void>
  /** Изменения пересчётов за этот день, от новых к старым. */
  records(date: string): Promise<CountRecord[]>
}
