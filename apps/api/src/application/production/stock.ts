import { addDays, checkPeriod, compareProducts, COVER_DAYS, type ProductState, sizeCode, type StockFilter, stockItem, type StockItem, stockList, stockWeight } from '@plastic/domain'
import { byProduct } from './by-product.ts'
import type { ProductionUnitOfWork, ProductRepository } from './ports.ts'
import type { ReportRepository } from './report-ports.ts'

/** Весь справочник с остатком на конец дня, в порядке формы. Период отчёта на него не влияет. */
export async function readStockAt(products: ProductRepository, reports: ReportRepository, date: string): Promise<StockItem[]> {
  const catalogue = (await products.list()).map(({ product }) => product.state).sort(compareProducts)
  const balances = await reports.openings(addDays(date, 1))
  const recent = byProduct(await reports.entries(addDays(date, 1 - COVER_DAYS), date))
  const marks = await reports.marks(date)
  return catalogue.map((product) => stockItem(product, balances.get(product.id) ?? '0', recent.get(product.id) ?? [], marks.get(product.id), date))
}

export type { StockFilter }

const PAGE = 50
export interface StockDto {
  date: string
  items: (Omit<StockItem, 'product' | 'cover'> & { product: ProductState; sizeCode: string | null })[]
  /** Подходит под фильтры на всех страницах. */
  total: number
  /** Вес всех подходящих позиций. */
  kg: string
  page: number
  pages: number
}

export const getStock =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (date: string, filter: StockFilter, page: number): Promise<StockDto> => {
    checkPeriod(date, date, today())
    return uow.read(async ({ products, reports }) => {
      const found = stockList(await readStockAt(products, reports, date), filter)
      const pages = Math.max(1, Math.ceil(found.length / PAGE))
      // Пока человек листал, позиций могло стать меньше.
      const shown = Math.min(page, pages)
      return {
        date, total: found.length, kg: stockWeight(found), page: shown, pages,
        items: found.slice((shown - 1) * PAGE, shown * PAGE).map(({ cover: _, ...item }) => ({ ...item, sizeCode: item.product.size && sizeCode(item.product.size) })),
      }
    })
  }
