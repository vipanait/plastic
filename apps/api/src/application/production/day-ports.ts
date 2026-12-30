import type { DayAmounts, DayProgress, DayStage, DayStatus, Inks, OutReason, Product, Role, StageMark, StageProgress, StageStatus, StockLine, Usual } from '@plastic/domain'

export interface WorkDayInfo {
  updatedAt: Date
  /** Имя. null — день перенесён из Excel. */
  updatedBy: string | null
  inks: Inks
}

/** Этап дня и кто отметил его последним. */
export interface StageInfo extends StageProgress { status: StageStatus; markedAt: Date | null; markedBy: string | null }
/** День в списке. filled — сколько позиций внесено в каждой части. */
export interface ListedDay extends WorkDayInfo, DayProgress { date: string; status: DayStatus; stages: Record<DayStage, StageInfo> }

export interface DayProduct {
  product: Product
  stock: StockLine
  entry: (DayAmounts & { version: number }) | null
  usual: Usual
}

export interface DayChange {
  line: DayProduct
  before: DayAmounts
  after: DayAmounts
  /** Версия, которую получит запись. */
  version: number
}

/** Так количества записаны в журнале. */
export interface AuditedAmounts { product_id: string; in: string; returned: string; out: string; out_other: string; out_reason: OutReason | null; in_is_auto: boolean }

export interface AuditedInks { ink_kg: string; thinner_l: string }

/** Одно сохранение дня из журнала. */
export interface DayRecord {
  at: Date
  /** Роль нынешняя: в журнале её нет. */
  by: { name: string; role: Role }
  before: { entries: AuditedAmounts[]; inks?: AuditedInks }
  after: { entries: AuditedAmounts[]; inks?: AuditedInks; confirmed: { product_id: string; code: string }[] }
  /** Нынешние названия позиций. */
  names: Record<string, string>
}

export interface DayRepository {
  /** Дни с записями, от новых к старым. */
  list(from: string, to: string): Promise<ListedDay[]>
  /** Первый день с записью Roll PP. */
  firstRoll(): Promise<string | null>
  info(date: string): Promise<WorkDayInfo | null>
  /** Без списка: активные позиции и скрытые с записью за день. Порядок любой. */
  read(date: string, productIds?: string[]): Promise<DayProduct[]>
  /** Блокирует эти позиции и PP PACK до конца транзакции и читает их вместе с движением следующих дней. */
  lock(date: string, productIds: string[]): Promise<DayProduct[]>
  /** Приход размеров L за день. */
  sizesL(date: string): Promise<{ productId: string; in: string }[]>
  /** Возвращает id дня. */
  save(date: string, memberId: string, changes: DayChange[], inks?: Inks): Promise<string>
  /** Прежняя отметка и id дня. Пустая отметка снимает прежнюю. */
  mark(date: string, memberId: string, stage: DayStage, mark: StageMark | null): Promise<{ dayId: string; before: StageMark | null }>
  /** Сохранения дня от новых к старым. */
  records(date: string): Promise<DayRecord[]>
  /** Есть записи из Excel, которые никто не правил. */
  hasImported(date: string, productId?: string): Promise<boolean>
}
