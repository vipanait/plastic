import { z } from 'zod'
import { requestedDate } from './dates.ts'

export const countSourceSchema = z.enum(['person', 'import'])
const note = z.string().max(500).nullable()

export const stockCountQuerySchema = z.object({ product_id: z.uuid(), date: requestedDate })
export const stockCountSchema = z.object({
  /** Остаток на конец дня по расчёту, без пересчёта этого дня. */
  expected: z.string(),
  /** Действующий пересчёт этого дня. */
  count: z.object({ id: z.uuid(), qty: z.string(), note: z.string().nullable(), source: countSourceSchema, version: z.int() }).nullable(),
})
export const addStockCountSchema = z.strictObject({ product_id: z.uuid(), date: requestedDate, qty: z.string(), note })
export const changeStockCountSchema = z.union([
  z.strictObject({ version: z.int().positive(), qty: z.string(), note }),
  z.strictObject({ version: z.int().positive(), status: z.literal('cancelled') }),
])

export type CountSource = z.infer<typeof countSourceSchema>
export type StockCount = z.infer<typeof stockCountSchema>
export type AddStockCount = z.infer<typeof addStockCountSchema>
export type ChangeStockCount = z.infer<typeof changeStockCountSchema>
