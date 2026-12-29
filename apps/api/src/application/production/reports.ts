import {
  addDays, checkPeriod, compareProducts, COVER_DAYS, type FlowGroup, type FlowMetric, fullDays, type ItemPeriod, partOf, type PeriodCharts, periodCharts, periodDetails, type PeriodTotals, periodTotals, type Processing, type ProductPart, type ProductState, sizeCode, type StockDay, stockDays,
  stockCover, sumEntries,
} from '@plastic/domain'
import { byProduct } from './by-product.ts'
import type { WorkDayInfo } from './day-ports.ts'
import type { ProductionUnitOfWork, ProductRepository } from './ports.ts'
import type { ReportCount, ReportEntry, ReportRepository } from './report-ports.ts'

export type ReportProductDto = Pick<ProductState, 'id' | 'kind' | 'line' | 'name' | 'unit' | 'kgPerPack' | 'status'> & { sizeCode: string | null }

/** Последний день периода с приходом, с расходом, с любым движением или пересчётом. */
export type DatedProductDto = ReportProductDto & { lastIn: string | null; lastOut: string | null; lastDate: string | null }

export interface DayReportDto {
  date: string
  today: string
  info: WorkDayInfo | null
  rows: { product: ReportProductDto; opening: string; day: StockDay; entry: ReportEntry | null; isInitial: boolean }[]
  processing: Processing[]
}
export interface TotalsReportDto {
  from: string
  to: string
  today: string
  products: DatedProductDto[]
  totals: PeriodTotals
  charts: PeriodCharts & { stock: { productId: string; name: string; line: ProductState['line']; unit: ProductState['unit']; closing: string; days: number }[] }
  counts: { productId: string; date: string; expected: string | null; qty: string; difference: string | null; note: string | null }[]
}
export interface ReportDetailsDto { from: string; to: string; metric: FlowMetric; group: FlowGroup; items: (DatedProductDto & { qty: string; kg: string })[]; kg: string }
export interface ReportDaysDto { from: string; to: string; rows: { product: ReportProductDto; opening: string; days: StockDay[] }[] }

/** Позиция за период. */
export interface PeriodRow { product: ProductState; opening: string; closing: string; days: StockDay[]; entries: ReportEntry[]; counts: ReportCount[] }

export const getDayReport =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (date: string = today()): Promise<DayReportDto> => {
    const now = today()
    checkPeriod(date, date, now)
    return uow.read(async ({ products, days, reports }) => {
      const rows = (await readPeriod(products, reports, date, date)).filter((row) => row.days.length > 0)
      return {
        date, today: now, info: await days.info(date), processing: periodTotals(rows.map(toItem)).processing,
        rows: rows.map((row) => ({
          product: toProduct(row.product), opening: row.opening, day: row.days[0]!, entry: row.entries[0] ?? null, isInitial: row.counts[0]?.isInitial ?? false,
        })),
      }
    })
  }

export const getTotals =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (from: string, to: string): Promise<TotalsReportDto> => {
    const now = today()
    checkPeriod(from, to, now)
    return uow.read(async ({ products, reports }) => {
      const rows = await readPeriod(products, reports, from, to)
      const totals = periodTotals(rows.map(toItem))
      // Сырьё рулонов стоит в отчёте и без движения, если есть остаток: его название тоже нужно.
      const materials = new Set(totals.roll.items.map((item) => item.productId))
      const counts = rows.flatMap((row) => row.counts.map((count) => {
        const { productId, date, qty, note, isInitial } = count
        const { expected, difference } = row.days.find((day) => day.date === date)!
        return { productId, date, qty, note, ...(isInitial ? { expected: null, difference: null } : { expected, difference }) }
      }))
      return {
        from, to, today: now, charts: { ...periodCharts(rows, from, to), stock: await readStock(reports, rows, to) }, totals, products: rows.filter((row) => row.days.length > 0 || materials.has(row.product.id)).map(toDated),
        // Сортировка устойчивая: внутри дня остаётся порядок формы.
        counts: counts.sort((a, b) => a.date.localeCompare(b.date)),
      }
    })
  }

/** Расшифровка главного числа: те же строки и формулы, что в getTotals. */
export const getReportDetails =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (from: string, to: string, metric: FlowMetric, group: FlowGroup): Promise<ReportDetailsDto> => {
    checkPeriod(from, to, today())
    return uow.read(async ({ products, reports }) => {
      const rows = await readPeriod(products, reports, from, to)
      const found = new Map(rows.map((row) => [row.product.id, row]))
      const { items, kg } = periodDetails(rows.map(toItem), metric, group)
      return { from, to, metric, group, kg, items: items.map(({ productId, ...item }) => ({ ...toDated(found.get(productId)!), ...item })) }
    })
  }

export const getReportDays =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (from: string, to: string, section: ProductPart): Promise<ReportDaysDto> => {
    checkPeriod(from, to, today())
    return uow.read(async ({ products, reports }) => {
      const rows = await readPeriod(products, reports, from, to)
      const shown = rows.filter((row) => partOf(row.product) === section && (row.days.length > 0 || row.opening !== '0'))
      return { from, to, rows: shown.map(({ product, opening, days }) => ({ product: toProduct(product), opening, days })) }
    })
  }

const toProduct = ({ id, kind, line, name, unit, kgPerPack, status, size }: ProductState): ReportProductDto =>
  ({ id, kind, line, name, unit, kgPerPack, status, sizeCode: size && sizeCode(size) })

const toDated = ({ product, days }: PeriodRow): DatedProductDto => ({
  ...toProduct(product), lastIn: days.findLast((day) => day.in !== '0')?.date ?? null, lastOut: days.findLast((day) => day.out !== '0')?.date ?? null, lastDate: days.at(-1)?.date ?? null,
})

/** Все позиции за период в порядке формы дня. Из этого чтения строятся все отчёты, поэтому их числа совпадают. */
export async function readPeriod(products: ProductRepository, reports: ReportRepository, from: string, to: string): Promise<PeriodRow[]> {
  const catalogue = (await products.list()).map(({ product }) => product.state).sort(compareProducts)
  const openings = await reports.openings(from)
  const entries = byProduct(await reports.entries(from, to))
  const counts = byProduct(await reports.counts(from, to))
  return catalogue.map((product) => {
    const row = { product, opening: openings.get(product.id) ?? '0', entries: entries.get(product.id) ?? [], counts: counts.get(product.id) ?? [] }
    const days = stockDays(row.opening, row.entries, row.counts)
    return { ...row, days, closing: days.at(-1)?.closing ?? row.opening }
  })
}

/** Запас сырья в днях, самое срочное первым. Средний расход не зависит от выбранного периода. */
async function readStock(reports: ReportRepository, rows: PeriodRow[], to: string) {
  const recent = byProduct(await reports.entries(addDays(to, 1 - COVER_DAYS), to))
  return rows.filter(({ product }) => product.kind === 'raw' && product.status === 'active')
    .flatMap(({ product, closing }) => {
      const cover = stockCover(closing, recent.get(product.id) ?? [])
      return cover === null ? [] : [{ cover, row: { productId: product.id, name: product.name, line: product.line, unit: product.unit, closing, days: fullDays(cover) } }]
    })
    // По точному запасу: «закончилось» важнее, чем «меньше дня».
    .sort((a, b) => a.cover.comparedTo(b.cover)).map(({ row }) => row)
}

export const toItem = ({ product, entries, closing }: PeriodRow): ItemPeriod => ({ product, closing, ...sumEntries(entries) })
