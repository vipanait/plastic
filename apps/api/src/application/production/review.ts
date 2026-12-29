import { checkPeriod, type DayGap, daysToReview, stockList } from '@plastic/domain'
import type { ProductionUnitOfWork } from './ports.ts'
import type { ChangeCursor, ChangeFilter, FlaggedChange } from './report-ports.ts'
import { readStockAt } from './stock.ts'

export interface ReviewDto {
  from: string
  to: string
  /** Сколько сырья на исходе на конец периода. */
  low: number
  /** Дни периода без полных записей, от новых к старым. */
  days: DayGap[]
  /** Сколько необычных операций за рабочие даты периода. */
  changes: number
}

export const getReview =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (from: string, to: string): Promise<ReviewDto> => {
    const now = today()
    checkPeriod(from, to, now)
    return uow.read(async ({ products, days, reports }) => {
      const stock = await readStockAt(products, reports, to)
      return {
        from, to,
        // Тот же отбор, что во вкладке «Stok»: число и список не разойдутся.
        low: stockList(stock, { show: 'low' }).length,
        days: daysToReview({ from, to, today: now, first: await reports.firstEntry(), firstRoll: await days.firstRoll() }, await days.list(from, to)),
        changes: await reports.countChanges(from, to, {}),
      }
    })
  }

const PAGE = 20
export interface ChangesDto {
  /** От новых сохранений к старым. */
  items: FlaggedChange[]
  /** Сколько подходит под фильтры на всех страницах. */
  total: number
  /** Позиции, у которых за период есть такие операции: из них выбирают в фильтре. */
  products: { id: string; name: string }[]
  next: ChangeCursor | null
}

export const getChanges =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (from: string, to: string, filter: ChangeFilter, after?: ChangeCursor): Promise<ChangesDto> => {
    checkPeriod(from, to, today())
    return uow.read(async ({ reports }) => {
      const found = await reports.changes(from, to, filter, PAGE + 1, after)
      const items = found.slice(0, PAGE)
      return {
        items, total: await reports.countChanges(from, to, filter), products: await reports.changedProducts(from, to),
        next: found.length > PAGE ? items.at(-1)!.cursor : null,
      }
    })
  }
