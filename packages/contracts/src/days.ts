import { z } from 'zod'
import { roleSchema } from './access.ts'
import { periodDays, requestedDate } from './dates.ts'
import { dayWarningSchema } from './error.ts'
import { productKindSchema, productLineSchema, productStatusSchema, productUnitSchema } from './production.ts'

export const dayStatusSchema = z.enum(['full', 'partial', 'empty'])
export const outReasonSchema = z.enum(['longsong', 'remelt', 'defect', 'sablon', 'other'])
export const dayParamsSchema = z.object({ date: requestedDate })

const MAX_PERIOD_DAYS = 62
/** Без параметров — последние 7 дней. */
export const dayPeriodSchema = z
  .object({ from: requestedDate.optional(), to: requestedDate.optional() })
  .refine(({ from, to }) => (from === undefined) === (to === undefined), { path: ['from'] })
  .refine(({ from, to }) => {
    if (!from || !to) return true
    const days = periodDays(from, to)
    return days >= 1 && days <= MAX_PERIOD_DAYS
  }, { path: ['from'] })

export const workDaySchema = z.object({
  date: z.iso.date(),
  status: dayStatusSchema,
  /** Сколько позиций внесено в каждой части. Автоматический приход PP PACK не считается. */
  filled: z.object({ lem: z.int().nonnegative(), jenis: z.int().nonnegative(), roll: z.int().nonnegative() }),
  updated_at: z.iso.datetime(),
  /** Имя. Пусто — день перенесён из Excel. */
  updated_by: z.string().nullable(),
})
export const dayListSchema = z.object({
  /** Сегодня по часовому поясу фабрики. */
  today: z.iso.date(),
  /** Первый день, открытый человеку. Пусто — открыты все прошедшие. */
  first_open: z.iso.date().nullable(),
  /** Только дни с записями, от новых к старым. */
  days: z.array(workDaySchema),
})

const amounts = {
  in: z.string(),
  returned: z.string(),
  out: z.string(),
  out_other: z.string(),
  out_reason: outReasonSchema.nullable(),
  in_is_auto: z.boolean(),
}
export const dayAmountsSchema = z.object(amounts)
export const dayProductSchema = z.object({
  id: z.uuid(),
  kind: productKindSchema,
  line: productLineSchema.nullable(),
  name: z.string(),
  unit: productUnitSchema,
  kg_per_pack: z.string().nullable(),
  size_code: z.string().nullable(),
  size_mark: z.enum(['L', 'PP']).nullable(),
  is_pp_pack: z.boolean(),
  status: productStatusSchema,
  /** Остаток накануне. */
  opening: z.string(),
  /** Пересчёт за этот день: остаток на конец дня равен ему. */
  count: z.string().nullable(),
  entry: z.object({ ...amounts, version: z.int() }).nullable(),
  /** Обычные числа позиции, по ним сайт сразу замечает возможную опечатку. */
  usual: z.object({
    in_max: z.string(), in_count: z.int(), out_max: z.string(), out_count: z.int(), entries: z.int(), in_filled: z.int(), out_filled: z.int(),
  }),
})
export const daySchema = z.object({
  date: z.iso.date(),
  today: z.iso.date(),
  updated_at: z.iso.datetime().nullable(),
  updated_by: z.string().nullable(),
  products: z.array(dayProductSchema),
})

export const dayHistoryQuerySchema = z.object({ product_id: z.uuid().optional() })
export const dayHistorySchema = z.object({
  /** От новых к старым. */
  changes: z.array(z.object({
    at: z.iso.datetime(),
    by: z.object({ name: z.string(), role: roleSchema }),
    items: z.array(z.object({
      product_id: z.uuid(), name: z.string(), before: dayAmountsSchema, after: dayAmountsSchema,
      /** Коды предупреждений, которые человек подтвердил. */
      confirmed: z.array(z.string()),
    })),
  })),
  /** Пересчёты склада за этот день, их исправления и отмены. От новых к старым. */
  counts: z.array(z.object({
    at: z.iso.datetime(), by: z.object({ name: z.string(), role: roleSchema }), product_id: z.uuid(), name: z.string(),
    cancelled: z.boolean(), before: z.string().nullable(), after: z.string(),
    previous_note: z.string().nullable(), note: z.string().nullable(),
  })),
  /** До первых правок здесь были числа из Excel. */
  imported: z.boolean(),
})
export type DayHistory = z.infer<typeof dayHistorySchema>

const MAX_ENTRIES = 2000
export const saveDaySchema = z.strictObject({
  /** Только изменённые позиции. */
  entries: z
    .array(z.strictObject({ product_id: z.uuid(), version: z.int().nonnegative(), ...amounts }))
    .min(1).max(MAX_ENTRIES)
    .refine((entries) => new Set(entries.map((entry) => entry.product_id)).size === entries.length, 'Позиция указана дважды'),
  /** Предупреждения, которые человек подтвердил. */
  confirmed: z.array(dayWarningSchema).max(MAX_ENTRIES * 5),
})

export type SaveDay = z.infer<typeof saveDaySchema>
export type DayStatus = z.infer<typeof dayStatusSchema>
export type OutReason = z.infer<typeof outReasonSchema>
export type WorkDay = z.infer<typeof workDaySchema>
export type DayList = z.infer<typeof dayListSchema>
export type DayAmounts = z.infer<typeof dayAmountsSchema>
export type DayProduct = z.infer<typeof dayProductSchema>
export type Day = z.infer<typeof daySchema>
