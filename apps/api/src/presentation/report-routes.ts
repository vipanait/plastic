import {
  type Changes, changesQuerySchema, changesSchema, reviewSchema, type ComparedKind, type Stock, stockQuerySchema, stockSchema, type Comparison, comparisonQuerySchema, comparisonReportSchema, type DayReport, dayReportQuerySchema, dayReportSchema, errorSchema, type FlowGroup, type FlowMetric, type ReportDays, reportDaysQuerySchema, reportDaysSchema,
  type ReportDetails, reportDetailsQuerySchema, reportDetailsSchema, type ReportProduct, type ReportSection,
  type TotalKey, type TotalsReport, totalsQuerySchema, totalsReportSchema,
} from '@plastic/contracts'
import type { ComparisonDto } from '../application/production/comparison.ts'
import type { ChangeCursor, ChangeFilter } from '../application/production/report-ports.ts'
import type { ChangesDto, ReviewDto } from '../application/production/review.ts'
import type { StockDto, StockFilter } from '../application/production/stock.ts'
import type { DatedProductDto, DayReportDto, ReportDaysDto, ReportDetailsDto, ReportProductDto, TotalsReportDto } from '../application/production/reports.ts'
import { toAmounts } from './day-routes.ts'
import { json } from './openapi.ts'
import type { createRouter } from './route.ts'

export interface ReportDeps {
  getDayReport(date?: string): Promise<DayReportDto>
  getTotals(from: string, to: string): Promise<TotalsReportDto>
  getReportDays(from: string, to: string, section: ReportSection): Promise<ReportDaysDto>
  getReportDetails(from: string, to: string, metric: FlowMetric, group: FlowGroup): Promise<ReportDetailsDto>
  getComparison(from: string, to: string, by: Comparison, kind: ComparedKind): Promise<ComparisonDto>
  getReview(from: string, to: string): Promise<ReviewDto>
  getChanges(from: string, to: string, filter: ChangeFilter, after?: ChangeCursor): Promise<ChangesDto>
  getStock(date: string, filter: StockFilter, page: number): Promise<StockDto>
}

const admins = ['admin'] as const
const failed = { default: json(errorSchema, 'Ошибка') }

const toProduct = ({ id, kind, line, name, unit, kgPerPack, sizeCode, status }: ReportProductDto): ReportProduct =>
  ({ id, kind, line, name, unit, kg_per_pack: kgPerPack, size_code: sizeCode, status })

const toDated = ({ lastIn, lastOut, lastDate, ...product }: DatedProductDto) => ({ ...toProduct(product), last_in: lastIn, last_out: lastOut, last_date: lastDate })

const toDay = ({ date, today, info, rows, processing }: DayReportDto): DayReport => ({
  date, today, updated_at: info?.updatedAt.toISOString() ?? null, updated_by: info?.updatedBy ?? null, processing,
  products: rows.map(({ product, opening, day, entry, isInitial }) => ({
    ...toProduct(product), opening, in: day.in, returned: entry?.returned ?? '0', out: day.out, out_other: entry?.outOther ?? '0', out_reason: entry?.outReason ?? null,
    expected: isInitial ? null : day.expected, count: day.count, closing: day.closing,
  })),
})

const toRoll = ({ produced, used, outOther, closing }: Omit<TotalsReportDto['totals']['roll'], 'codes' | 'items'>) => ({ produced, used, out_other: outOther, closing })

const toTotals = ({ from, to, today, products, totals, charts, counts }: TotalsReportDto): TotalsReport => ({
  from, to, today, products: products.map(toDated), reasons: totals.reasons, processing: totals.processing, size_codes: totals.sizeCodes, all_size_codes: totals.allSizeCodes,
  tables: Object.fromEntries(Object.entries(totals.tables).map(([key, { items, kg }]) =>
    [key, { items: items.map((item) => ({ product_id: item.productId, qty: item.qty, kg: item.kg })), kg }])) as Record<TotalKey, TotalsReport['tables'][TotalKey]>,
  lem: { produced: totals.lem.produced, sold: totals.lem.sold, to_pp_pack: totals.lem.toPpPack, longsong_pp: totals.lem.longsongPp, out_other: totals.lem.outOther, closing: totals.lem.closing },
  roll: {
    ...toRoll(totals.roll), codes: totals.roll.codes.map((row) => ({ code: row.code, ...toRoll(row) })),
    items: totals.roll.items.map(({ productId, ...item }) => ({ product_id: productId, ...item })),
  },
  charts: { ...charts, stock: charts.stock.map(({ productId, ...row }) => ({ product_id: productId, ...row })) },
  counts: counts.map(({ productId, ...count }) => ({ product_id: productId, ...count })),
})

const toDays = ({ from, to, rows }: ReportDaysDto): ReportDays => ({
  from, to, products: rows.map(({ product, opening, days }) => ({
    ...toProduct(product), opening, days: days.map(({ date, in: income, out, closing }) => ({ date, in: income, out, closing })),
  })),
})

const toDetails = ({ items, ...report }: ReportDetailsDto): ReportDetails => ({ ...report, items: items.map(({ qty, kg, ...product }) => ({ ...toDated(product), qty, kg })) })

const toCursor = ({ log, position }: ChangeCursor) => `${log}-${position}`
const parseCursor = (text: string): ChangeCursor => { const [log, position] = text.split('-').map(Number); return { log: log!, position: position! } }
const toChanges = ({ items, total, products, next }: ChangesDto): Changes => ({
  total, products, next_cursor: next && toCursor(next), items: items.map(({ cursor, at, before, after, ...item }) => ({ ...item, id: toCursor(cursor), at: at.toISOString(), before: toAmounts(before), after: toAmounts(after) })),
})

const toStock = ({ items, ...report }: StockDto): Stock => ({
  ...report, items: items.map(({ product, sizeCode, closing, kg, perDay, coverDays, historyFrom, lastMove, lastCount }) => ({
    ...toProduct({ ...product, sizeCode }), closing, kg, per_day: perDay, cover_days: coverDays, history_from: historyFrom, last_move: lastMove, last_count: lastCount,
  })),
})

export function reportRoutes(route: ReturnType<typeof createRouter>, deps: ReportDeps): void {
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/day', summary: 'Отчёт за день', request: { query: dayReportQuerySchema },
      responses: { 200: json(dayReportSchema, 'Позиции с движением'), ...failed },
    },
    async (c) => c.json(toDay(await deps.getDayReport(c.req.valid('query').date)), 200),
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/totals', summary: 'Итоги за период до 366 дней', request: { query: totalsQuerySchema },
      responses: { 200: json(totalsReportSchema, 'Итоги, пересчёты и остатки по кодам размеров'), ...failed },
    },
    async (c) => {
      const { from, to } = c.req.valid('query')
      return c.json(toTotals(await deps.getTotals(from, to)), 200)
    },
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/days', summary: 'Позиции по дням за период до 31 дня', request: { query: reportDaysQuerySchema },
      responses: { 200: json(reportDaysSchema, 'Позиции по дням'), ...failed },
    },
    async (c) => {
      const { from, to, section } = c.req.valid('query')
      return c.json(toDays(await deps.getReportDays(from, to, section)), 200)
    },
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/details', summary: 'Из каких позиций сложилось главное число', request: { query: reportDetailsQuerySchema },
      responses: { 200: json(reportDetailsSchema, 'Позиции и их вклад в кг'), ...failed },
    },
    async (c) => {
      const { from, to, metric, group } = c.req.valid('query')
      return c.json(toDetails(await deps.getReportDetails(from, to, metric, group)), 200)
    },
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/comparison', summary: 'Главные числа против прошлого периода или прошлого года', request: { query: comparisonQuerySchema },
      responses: { 200: json(comparisonReportSchema, 'Изменения или причина, почему сравнить нельзя'), ...failed },
    },
    async (c) => {
      const { from, to, compare, period } = c.req.valid('query')
      return c.json(await deps.getComparison(from, to, compare, period), 200)
    },
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/review', summary: 'На что посмотреть за период: запас сырья, дни без записей, необычные операции', request: { query: totalsQuerySchema },
      responses: { 200: json(reviewSchema, 'Независимые счётчики'), ...failed },
    },
    async (c) => {
      const { from, to } = c.req.valid('query')
      return c.json(await deps.getReview(from, to), 200)
    },
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/changes', summary: 'Необычные операции за рабочие даты периода', request: { query: changesQuerySchema },
      responses: { 200: json(changesSchema, 'Страница операций'), ...failed },
    },
    async (c) => {
      const { from, to, reason, product_id: productId, cursor } = c.req.valid('query')
      return c.json(toChanges(await deps.getChanges(from, to, { reason, productId }, cursor ? parseCursor(cursor) : undefined)), 200)
    },
  )
  route(
    admins,
    {
      method: 'get', path: '/v1/reports/stock', summary: 'Остатки по справочнику на конец дня', request: { query: stockQuerySchema },
      responses: { 200: json(stockSchema, 'Страница позиций'), ...failed },
    },
    async (c) => {
      const { date, page, ...filter } = c.req.valid('query')
      return c.json(toStock(await deps.getStock(date, filter, page)), 200)
    },
  )
}
