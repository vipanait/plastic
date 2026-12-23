import type { DayAmounts, DayStatus, Product, StockLine, Usual } from '@plastic/domain'

export interface WorkDayInfo {
  updatedAt: Date
  /** Имя. null — день перенесён из Excel. */
  updatedBy: string | null
}

export interface DayProduct {
  product: Product
  stock: StockLine
  entry: (DayAmounts & { version: number }) | null
  usual: Usual
}

export interface DayRepository {
  /** Дни с записями, от новых к старым. */
  list(from: string, to: string): Promise<(WorkDayInfo & { date: string; status: DayStatus })[]>
  info(date: string): Promise<WorkDayInfo | null>
  /** Без списка: активные позиции и скрытые с записью за день. Порядок любой. */
  read(date: string, productIds?: string[]): Promise<DayProduct[]>
}
