import { addDays, compareProducts, COVER_DAYS, type ProductState, stockCover } from '@plastic/domain'
import { byProduct } from './by-product.ts'
import type { ProductRepository } from './ports.ts'
import type { ReportRepository } from './report-ports.ts'

/** Позиция на складе. cover — запас в днях без округления, пусто — позицию не расходовали или это не сырьё. */
export interface StockRow { product: ProductState; closing: string; cover: ReturnType<typeof stockCover> }

/** Все позиции справочника с остатком на конец дня, в порядке формы. Период отчёта на них не влияет. */
export async function readStockAt(products: ProductRepository, reports: ReportRepository, date: string): Promise<StockRow[]> {
  const catalogue = (await products.list()).map(({ product }) => product.state).sort(compareProducts)
  const balances = await reports.openings(addDays(date, 1))
  const recent = byProduct(await reports.entries(addDays(date, 1 - COVER_DAYS), date))
  return catalogue.map((product) => {
    const closing = balances.get(product.id) ?? '0'
    return { product, closing, cover: isActiveRaw(product) ? stockCover(closing, recent.get(product.id) ?? []) : null }
  })
}

/** Запас в днях считается только для действующего сырья. */
export const isActiveRaw = ({ kind, status }: ProductState): boolean => kind === 'raw' && status === 'active'
