import { addDays, dayStatus, toQuantity, type Usual } from '@plastic/domain'
import { and, asc, desc, eq, gt, gte, inArray, lte, or, sql } from 'drizzle-orm'
import type { DayProduct, DayRepository } from '../../application/production/day-ports.ts'
import { balancesAt } from './balances.ts'
import type { Tx } from './client.ts'
import { toProduct } from './product-repository.ts'
import { dayEntries, members, products, stockCounts, workDays } from './schema.ts'

const filled = or(gt(dayEntries.qtyIn, '0'), gt(dayEntries.qtyOut, '0'))!
/** По скольким последним записям видно, что для позиции обычно (PRD-7). */
const RECENT = 60

export function createDayRepository(tx: Tx): DayRepository {
  const info = () => tx.select({ date: workDays.workDate, updatedAt: workDays.updatedAt, updatedBy: members.fullName }).from(workDays).leftJoin(members, eq(members.id, workDays.updatedBy))

  return {
    async list(from, to) {
      const between = and(gte(workDays.workDate, from), lte(workDays.workDate, to))
      const days = await info().where(between).orderBy(desc(workDays.workDate))
      const parts = await tx
        .select({
          date: dayEntries.workDate,
          lem: sql<boolean>`bool_or(${products.kind} = 'lem')`,
          jenis: sql<boolean>`bool_or(${products.kind} <> 'lem' and (${dayEntries.qtyOut} > 0 or not ${dayEntries.inIsAuto}))`,
        })
        .from(dayEntries)
        .innerJoin(products, eq(products.id, dayEntries.productId))
        .where(and(gte(dayEntries.workDate, from), lte(dayEntries.workDate, to), filled))
        .groupBy(dayEntries.workDate)
      const byDate = new Map(parts.map((part) => [part.date, part]))
      return days.map((day) => ({ ...day, status: dayStatus(byDate.get(day.date) ?? { lem: false, jenis: false }) }))
    },

    async info(date) {
      const [day] = await info().where(eq(workDays.workDate, date))
      return day ? { updatedAt: day.updatedAt, updatedBy: day.updatedBy } : null
    },

    async read(date, productIds) {
      if (productIds?.length === 0) return []
      const entries = await tx
        .select()
        .from(dayEntries)
        .where(and(eq(dayEntries.workDate, date), productIds ? inArray(dayEntries.productId, productIds) : undefined))
      const withEntry = entries.filter((entry) => Number(entry.qtyIn) > 0 || Number(entry.qtyOut) > 0).map((entry) => entry.productId)
      const rows = await tx
        .select()
        .from(products)
        .where(productIds ? inArray(products.id, productIds) : or(eq(products.status, 'active'), withEntry.length ? inArray(products.id, withEntry) : undefined))
      const ids = rows.map((row) => row.id)
      if (ids.length === 0) return []

      const opening = await balancesAt(tx, { date: addDays(date, -1), productIds: ids })
      const counts = await tx
        .select({ productId: stockCounts.productId, date: stockCounts.countDate, qty: stockCounts.qty })
        .from(stockCounts)
        .where(and(eq(stockCounts.status, 'active'), gte(stockCounts.countDate, date), inArray(stockCounts.productId, ids)))
        .orderBy(asc(stockCounts.countDate))
      const later = productIds
        ? await tx
            .select({ productId: dayEntries.productId, date: dayEntries.workDate, in: dayEntries.qtyIn, out: dayEntries.qtyOut })
            .from(dayEntries)
            .where(and(gt(dayEntries.workDate, date), inArray(dayEntries.productId, ids), filled))
            .orderBy(asc(dayEntries.workDate))
        : []
      const usual = await usualAmounts(tx, date, ids)

      return rows.map((row): DayProduct => {
        const entry = entries.find((item) => item.productId === row.id)
        const count = counts.find((item) => item.productId === row.id && item.date === date)
        // Движение в день следующего пересчёта на остаток уже не влияет.
        const next = counts.find((item) => item.productId === row.id && item.date > date)?.date
        return {
          product: toProduct(row),
          stock: {
            opening: opening.get(row.id) ?? '0',
            count: count ? toQuantity(count.qty) : null,
            later: later.filter((item) => item.productId === row.id && (!next || item.date < next)),
          },
          entry: entry
            ? {
                in: toQuantity(entry.qtyIn), returned: toQuantity(entry.qtyReturned), out: toQuantity(entry.qtyOut), outOther: toQuantity(entry.qtyOutOther),
                outReason: entry.outReason, inIsAuto: entry.inIsAuto, version: entry.version,
              }
            : null,
          usual: usual.get(row.id)!,
        }
      })
    },
  }
}

/** Последние записи до этого дня: сам день не участвует, иначе опечатка стала бы нормой. */
async function usualAmounts(tx: Tx, date: string, ids: string[]): Promise<Map<string, Usual>> {
  const recent = (column: 'qty_in' | 'qty_out') => sql`(
    select max(qty) as max, count(*)::int as count from (
      select ${sql.identifier(column)} as qty from app.day_entries
      where product_id = ${products.id} and work_date < ${date}::date and ${sql.identifier(column)} > 0
      order by work_date desc limit ${RECENT}
    ) last)`
  const rows = await tx.execute<{ id: string; in_max: string; in_count: number; out_max: string; out_count: number; entries: number; in_filled: number; out_filled: number }>(sql`
    select ${products.id} as id,
      trim_scale(coalesce(income.max, 0))::text as in_max, income.count as in_count,
      trim_scale(coalesce(outcome.max, 0))::text as out_max, outcome.count as out_count,
      recent.entries, recent.in_filled, recent.out_filled
    from ${products}
    cross join lateral ${recent('qty_in')} income
    cross join lateral ${recent('qty_out')} outcome
    cross join lateral (
      select count(*)::int as entries, (count(*) filter (where qty_in > 0))::int as in_filled, (count(*) filter (where qty_out > 0))::int as out_filled
      from (
        select qty_in, qty_out from app.day_entries
        where product_id = ${products.id} and work_date < ${date}::date and (qty_in > 0 or qty_out > 0)
        order by work_date desc limit ${RECENT}
      ) last
    ) recent
    where ${inArray(products.id, ids)}`)
  return new Map(rows.map((row) => [row.id, {
    inMax: row.in_max, inCount: row.in_count, outMax: row.out_max, outCount: row.out_count,
    entries: row.entries, inFilled: row.in_filled, outFilled: row.out_filled,
  }]))
}
