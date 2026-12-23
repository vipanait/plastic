import { addDays, toQuantity } from '@plastic/domain'
import { and, asc, eq, gt, gte, lte, or, sql } from 'drizzle-orm'
import type { ReportRepository } from '../../application/production/report-ports.ts'
import { balancesAt } from './balances.ts'
import type { Tx } from './client.ts'
import { dayEntries, stockCounts } from './schema.ts'

export const createReportRepository = (tx: Tx): ReportRepository => ({
  openings: (date) => balancesAt(tx, { date: addDays(date, -1) }),

  async entries(from, to) {
    const rows = await tx
      .select({
        productId: dayEntries.productId, date: dayEntries.workDate, in: dayEntries.qtyIn, returned: dayEntries.qtyReturned, out: dayEntries.qtyOut,
        outOther: dayEntries.qtyOutOther, outReason: dayEntries.outReason,
      })
      .from(dayEntries)
      .where(and(gte(dayEntries.workDate, from), lte(dayEntries.workDate, to), or(gt(dayEntries.qtyIn, '0'), gt(dayEntries.qtyOut, '0'))))
      .orderBy(asc(dayEntries.workDate))
    return rows.map((row) => ({ ...row, in: toQuantity(row.in), returned: toQuantity(row.returned), out: toQuantity(row.out), outOther: toQuantity(row.outOther) }))
  },

  async counts(from, to) {
    const rows = await tx
      .select({
        productId: stockCounts.productId, date: stockCounts.countDate, qty: stockCounts.qty, note: stockCounts.note,
        // Имена таблиц написаны полностью: Drizzle подставил бы просто product_id, и колонка сравнилась бы сама с собой.
        isInitial: sql<boolean>`not exists (
          select 1 from app.stock_counts earlier
          where earlier.product_id = app.stock_counts.product_id and earlier.status = 'active' and earlier.count_date < app.stock_counts.count_date
        ) and not exists (
          select 1 from app.day_entries moved
          where moved.product_id = app.stock_counts.product_id and moved.work_date <= app.stock_counts.count_date and (moved.qty_in > 0 or moved.qty_out > 0)
        )`,
      })
      .from(stockCounts)
      .where(and(eq(stockCounts.status, 'active'), gte(stockCounts.countDate, from), lte(stockCounts.countDate, to)))
      .orderBy(asc(stockCounts.countDate))
    return rows.map((row) => ({ ...row, qty: toQuantity(row.qty) }))
  },
})
