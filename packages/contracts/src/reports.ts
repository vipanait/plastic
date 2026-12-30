import { z } from 'zod'
import { periodDays, requestedDate } from './dates.ts'
import { dayAmountsSchema, dayStageSchema, outReasonSchema } from './days.ts'
import { roleSchema } from './access.ts'
import { productKindSchema, productLineSchema, productPartSchema, productStatusSchema, productUnitSchema } from './production.ts'

export const MAX_TOTALS_DAYS = 366
export const MAX_REPORT_DAYS = 31
const fits = (max: number) => ({ from, to }: { from: string; to: string }) => periodDays(from, to) >= 1 && periodDays(from, to) <= max

/** Без даты — сегодня. */
export const dayReportQuerySchema = z.object({ date: requestedDate.optional() })
export const totalsQuerySchema = z.object({ from: requestedDate, to: requestedDate }).refine(fits(MAX_TOTALS_DAYS), { path: ['from'] })
export const reportSectionSchema = z.enum(['jenis', 'lem', 'roll'])
export const reportDaysQuerySchema = z
  .object({ from: requestedDate, to: requestedDate, section: reportSectionSchema })
  .refine(fits(MAX_REPORT_DAYS), { path: ['from'] })

const productFields = {
  id: z.uuid(), kind: productKindSchema, line: productLineSchema.nullable(), name: z.string(), unit: productUnitSchema, kg_per_pack: z.string().nullable(),
  size_code: z.string().nullable(), status: productStatusSchema,
}
export const reportProductSchema = z.object(productFields)

const processingSchema = z.object({
  line: productLineSchema, taken: z.string(), produced: z.string(), loss: z.string(),
  /** Пусто, если заготовок не брали. */
  percent: z.string().nullable(),
})

export const dayReportSchema = z.object({
  date: z.iso.date(), today: z.iso.date(), updated_at: z.iso.datetime().nullable(), updated_by: z.string().nullable(),
  /** Позиции с движением или пересчётом, в порядке формы дня. */
  products: z.array(z.object({
    ...productFields, opening: z.string(), in: z.string(), returned: z.string(), out: z.string(), out_other: z.string(), out_reason: outReasonSchema.nullable(),
    /** Остаток по расчёту, без пересчёта этого дня. Пусто у начального остатка. */
    expected: z.string().nullable(), count: z.string().nullable(), closing: z.string(),
  })),
  processing: z.array(processingSchema),
})

/** Последний день периода с приходом, с расходом, с любым движением или пересчётом. */
const datedProduct = { ...productFields, last_in: z.iso.date().nullable(), last_out: z.iso.date().nullable(), last_date: z.iso.date().nullable() }
export const flowMetricSchema = z.enum(['produced', 'sold', 'closing'])
export const flowGroupSchema = z.enum(['finished', 'lem'])
export const reportDetailsQuerySchema = z
  .object({ from: requestedDate, to: requestedDate, metric: flowMetricSchema, group: flowGroupSchema })
  .refine(fits(MAX_TOTALS_DAYS), { path: ['from'] })
/** Из каких позиций сложилось главное число. Количество — в единице позиции, kg — её вклад в итог. */
export const reportDetailsSchema = z.object({
  from: z.iso.date(), to: z.iso.date(), metric: flowMetricSchema, group: flowGroupSchema,
  items: z.array(z.object({ ...datedProduct, qty: z.string(), kg: z.string() })), kg: z.string(),
})

export const comparisonSchema = z.enum(['previous', 'year'])
export const comparedKindSchema = z.enum(['month', 'days'])
/** period=month — календарный месяц с первого числа: он сравнивается с месяцем, а не с тем же числом дней. */
export const comparisonQuerySchema = z
  .object({ from: requestedDate, to: requestedDate, compare: comparisonSchema, period: comparedKindSchema })
  .refine(fits(MAX_TOTALS_DAYS), { path: ['from'] })
  .refine(({ from, to, period }) => period === 'days' || (from.endsWith('-01') && from.slice(0, 7) === to.slice(0, 7)), { path: ['period'] })
/** difference = выбранный период − база. percent пуст, если база не больше нуля. Всё поле пусто, если данных за базу нет: это не ноль. */
const changeSchema = z.object({ base: z.string(), difference: z.string(), percent: z.string().nullable() }).nullable()
const groupChangesSchema = z.object({
  produced: changeSchema, sold: changeSchema,
  /** Остаток на конец периода, без процента. */
  closing: changeSchema,
  /** Записи начались внутри базы с этого дня, поэтому она неполная. */
  since: z.iso.date().nullable(),
})
export const comparisonReportSchema = z.object({
  from: z.iso.date(), to: z.iso.date(),
  base: z.object({ from: z.iso.date(), to: z.iso.date() }).nullable(),
  /** Почему сравнить нельзя: даты раньше 2000 года или база пересекается с выбранным периодом. */
  reason: z.enum(['too_early', 'overlap']).nullable(),
  changes: z.object({
    finished: groupChangesSchema, lem: groupChangesSchema,
    /** Процент потерь за базу и разница в процентных пунктах. */
    loss: z.object({ base: z.string(), difference: z.string() }).nullable(),
  }).nullable(),
})

export const reviewSchema = z.object({
  from: z.iso.date(), to: z.iso.date(),
  /** Сколько действующего сырья на конец периода хватит меньше чем на 7 дней или ушло в минус. */
  low: z.int(),
  /** Дни без записей или с записями не во всех таблицах, от новых к старым. Без сегодняшнего и без дат до первой записи. */
  days: z.array(z.object({ date: z.iso.date(), status: z.enum(['empty', 'partial']), missing: z.array(productPartSchema), stages: z.array(dayStageSchema) })),
  /** Сколько необычных операций: то же, что total в changes без фильтров. */
  changes: z.int(),
})
export const changeReasonSchema = z.enum(['UNUSUALLY_LARGE', 'UNUSUAL_COLUMN', 'NOT_ENOUGH_STOCK', 'PP_PACK_EDITED'])
const cursorPattern = /^\d{1,15}-\d{1,6}$/
export const changesQuerySchema = z
  .object({ from: requestedDate, to: requestedDate, reason: changeReasonSchema.optional(), product_id: z.uuid().optional(), cursor: z.string().regex(cursorPattern).optional() })
  .refine(fits(MAX_TOTALS_DAYS), { path: ['from'] })
export const changesSchema = z.object({
  /** Одна строка — одна позиция в одном сохранении дня, от новых сохранений к старым. */
  items: z.array(z.object({
    id: z.string(), date: z.iso.date(), at: z.iso.datetime(), by: z.object({ name: z.string(), role: roleSchema }).nullable(),
    product: z.object({ id: z.uuid(), name: z.string(), unit: productUnitSchema, kind: productKindSchema }),
    /** column пуст, если к причине не относится или в журнале его нет. */
    reasons: z.array(z.object({ code: changeReasonSchema, column: z.enum(['in', 'out']).nullable() })),
    before: dayAmountsSchema, after: dayAmountsSchema,
  })),
  /** Подходит под фильтры на всех страницах. */
  total: z.int(),
  /** Позиции с такими операциями за период, без учёта фильтров. */
  products: z.array(z.object({ id: z.uuid(), name: z.string() })),
  /** Передать в cursor, чтобы получить следующую страницу. */
  next_cursor: z.string().nullable(),
})

export const stockShowSchema = z.enum(['all', 'low', 'zero', 'idle'])
export const stockPartSchema = z.enum(['lem', 'lem_sale', 'raw', 'semi', 'finished', 'pop_ice', 'waste', 'roll', 'pp_finished', 'pp_raw', 'pp_waste'])
export const stockSortSchema = z.enum(['form', 'name', 'cover', 'balance', 'last_move'])
export const stockQuerySchema = z.object({
  /** Остаток на конец этого дня. */
  date: requestedDate,
  /** low — сырьё на исходе, zero — нулевой остаток, idle — остаток есть, а движения нет 60 дней или дольше. */
  show: stockShowSchema.optional(),
  /** finished — вместе с Pop Ice, lem_sale — размеры без L и PP, pp_finished, pp_raw и pp_waste — готовая печать, сырьё и отходы рулонов. */
  part: stockPartSchema.optional(),
  q: z.string().max(80).optional(), sort: stockSortSchema.optional(), page: z.coerce.number().int().min(1).max(1000).default(1),
})
export const stockSchema = z.object({
  date: z.iso.date(),
  items: z.array(z.object({
    ...productFields, closing: z.string(), kg: z.string(),
    /** Средний расход в производство за 30 дней. Пусто, если это не действующее сырьё. */
    per_day: z.string().nullable(),
    /** Полных дней запаса. Пусто, если расхода не было или остаток отрицательный. */
    cover_days: z.int().nullable(),
    /** Учёт позиции начался позже, чем 30 дней назад: средний расход может быть занижен. */
    history_from: z.iso.date().nullable(),
    /** Последний ненулевой приход или расход не позже date. Пересчёт — отдельно. */
    last_move: z.iso.date().nullable(), last_count: z.iso.date().nullable(),
  })),
  /** Подходит под фильтры на всех страницах, kg — их общий вес. */
  total: z.int(), kg: z.string(), page: z.int(), pages: z.int(),
})

export const totalKeySchema = z.enum(['production', 'usage', 'purchase', 'sales', 'waste_shipped', 'returned', 'out_other'])
const totalTableSchema = z.object({ items: z.array(z.object({ product_id: z.uuid(), qty: z.string(), kg: z.string() })), kg: z.string() })
const flow = { produced: z.string(), sold: z.string() }
const closingFlowSchema = z.object({ ...flow, closing: z.string() })
const chartPartsSchema = z.array(z.object({
  from: z.iso.date(), to: z.iso.date(), finished: z.object(flow), lem: z.object(flow),
  losses: z.array(z.object({ line: productLineSchema, percent: z.string().nullable() })),
}))
export const reportChartsSchema = z.object({
  step: z.enum(['day', 'week', 'month']),
  parts: chartPartsSchema,
  /** Те же ряды неделями, если период по дням длиннее недели. */
  weekly: chartPartsSchema.nullable(),
  /** Кг. finished — готовая продукция, lem — размеры без L и PP. */
  summary: z.object({ finished: closingFlowSchema, lem: closingFlowSchema, loss: z.object({ kg: z.string(), percent: z.string().nullable() }) }),
  /** Сырьё, которое расходовали в последние 30 дней периода: на сколько дней хватит остатка. */
  stock: z.array(z.object({ product_id: z.uuid(), name: z.string(), line: productLineSchema.nullable(), unit: productUnitSchema, closing: z.string(), days: z.int() })),
})
const rollFlow = { produced: z.string(), used: z.string(), out_other: z.string(), closing: z.string() }
const sizeCodeSchema = z.object({ code: z.string(), closing: z.string() })
export const totalsReportSchema = z.object({
  from: z.iso.date(), to: z.iso.date(), today: z.iso.date(),
  /** Позиции, которые встречаются ниже, в порядке формы дня. */
  products: z.array(z.object(datedProduct)),
  tables: z.record(totalKeySchema, totalTableSchema),
  reasons: z.array(z.object({ reason: outReasonSchema, kg: z.string() })),
  processing: z.array(processingSchema),
  lem: z.object({ produced: z.string(), sold: z.string(), to_pp_pack: z.string(), longsong_pp: z.string(), out_other: z.string(), closing: z.string() }),
  /** Рулоны PP в кг, used — на клеевую машину. items — сырьё и отходы PP в единице позиции. */
  roll: z.object({
    ...rollFlow, codes: z.array(z.object({ code: z.string(), ...rollFlow })),
    items: z.array(z.object({ product_id: z.uuid(), in: z.string(), out: z.string(), closing: z.string() })),
  }),
  size_codes: z.array(sizeCodeSchema),
  /** Все коды справочника, в том числе с нулевой суммой. В выгрузку не входят. */
  all_size_codes: z.array(sizeCodeSchema),
  charts: reportChartsSchema,
  /** Пересчёты склада по возрастанию даты. У начального остатка расчёта и разницы нет. */
  counts: z.array(z.object({
    product_id: z.uuid(), date: z.iso.date(), expected: z.string().nullable(), qty: z.string(), difference: z.string().nullable(), note: z.string().nullable(),
  })),
})

export const reportDaysSchema = z.object({
  from: z.iso.date(), to: z.iso.date(),
  /** Позиции с движением или остатком в периоде, в том числе скрытые. */
  products: z.array(z.object({
    ...productFields,
    /** Остаток накануне периода. */
    opening: z.string(),
    /** Только дни с движением или пересчётом. В остальные дни остаток прежний. */
    days: z.array(z.object({ date: z.iso.date(), in: z.string(), out: z.string(), closing: z.string() })),
  })),
})

export type ReportSection = z.infer<typeof reportSectionSchema>
export type ReportProduct = z.infer<typeof reportProductSchema>
export type DayReport = z.infer<typeof dayReportSchema>
export type TotalKey = z.infer<typeof totalKeySchema>
export type ReportCharts = z.infer<typeof reportChartsSchema>
export type TotalsReport = z.infer<typeof totalsReportSchema>
export type FlowMetric = z.infer<typeof flowMetricSchema>
export type FlowGroup = z.infer<typeof flowGroupSchema>
export type ReportDetails = z.infer<typeof reportDetailsSchema>
export type Comparison = z.infer<typeof comparisonSchema>
export type ComparedKind = z.infer<typeof comparedKindSchema>
export type ComparisonReport = z.infer<typeof comparisonReportSchema>
export type Review = z.infer<typeof reviewSchema>
export type ChangeReason = z.infer<typeof changeReasonSchema>
export type Changes = z.infer<typeof changesSchema>
export type Stock = z.infer<typeof stockSchema>
export type StockShow = z.infer<typeof stockShowSchema>
export type StockPart = z.infer<typeof stockPartSchema>
export type StockSort = z.infer<typeof stockSortSchema>
export type ReportDays = z.infer<typeof reportDaysSchema>
