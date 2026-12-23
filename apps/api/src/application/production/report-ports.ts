import type { OutReason } from '@plastic/domain'

export interface ReportEntry { productId: string; date: string; in: string; returned: string; out: string; outOther: string; outReason: OutReason | null }
export interface ReportCount {
  productId: string
  date: string
  qty: string
  note: string | null
  /** До него у позиции не было ни движения, ни пересчётов: это начальный остаток, а не расхождение склада. */
  isInitial: boolean
}

export interface ReportRepository {
  /** Остаток каждой позиции накануне дня. */
  openings(date: string): Promise<Map<string, string>>
  /** Ненулевые записи по возрастанию даты. */
  entries(from: string, to: string): Promise<ReportEntry[]>
  /** Действующие пересчёты по возрастанию даты. */
  counts(from: string, to: string): Promise<ReportCount[]>
}
