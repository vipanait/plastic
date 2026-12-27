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

/** Первые и последние даты позиции: ненулевые записи и действующие пересчёты. */
export interface ProductMarks { firstEntry: string | null; lastEntry: string | null; firstCount: string | null; lastCount: string | null }

export interface ReportRepository {
  /** Остаток каждой позиции накануне дня. */
  openings(date: string): Promise<Map<string, string>>
  /** Ненулевые записи по возрастанию даты. */
  entries(from: string, to: string): Promise<ReportEntry[]>
  /** Действующие пересчёты по возрастанию даты. */
  counts(from: string, to: string): Promise<ReportCount[]>
  /** По данным не позже дня. Позиций без записей и пересчётов в ответе нет. */
  marks(date: string): Promise<Map<string, ProductMarks>>
}
