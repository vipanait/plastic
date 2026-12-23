import { addDays, toQuantity } from '@plastic/domain'
import { and, desc, eq, sql } from 'drizzle-orm'
import type { AuditedCount, StockCountRepository, StockCountState } from '../../application/production/count-ports.ts'
import { balancesAt } from './balances.ts'
import type { Tx } from './client.ts'
import { auditLog, members, products, stockCounts } from './schema.ts'

type Row = typeof stockCounts.$inferSelect
const toState = ({ id, productId, countDate, qty, note, source, version }: Row): StockCountState =>
  ({ id, productId, date: countDate, qty: toQuantity(qty), note, source, version })

export function createCountRepository(tx: Tx): StockCountRepository {
  const active = eq(stockCounts.status, 'active')
  const touched = { updatedAt: sql`now()` }
  return {
    async expected(productId, date) {
      const before = (await balancesAt(tx, { date: addDays(date, -1), productIds: [productId] })).get(productId) ?? '0'
      const [row] = await tx.execute<{ qty: string }>(sql`
        select trim_scale(${before}::numeric + coalesce((
          select qty_in - qty_out from app.day_entries where product_id = ${productId} and work_date = ${date}::date
        ), 0))::text as qty`)
      return row!.qty
    },
    async find(productId, date) {
      const [row] = await tx.select().from(stockCounts).where(and(active, eq(stockCounts.productId, productId), eq(stockCounts.countDate, date)))
      return row ? toState(row) : null
    },
    async findById(id) {
      const [row] = await tx.select().from(stockCounts).where(and(active, eq(stockCounts.id, id)))
      return row ? toState(row) : null
    },
    async add({ id, productId, date, qty, note, source }, memberId) {
      await tx.insert(stockCounts).values({ id, productId, countDate: date, qty, note, source, createdBy: memberId })
    },
    async save({ id, qty, note, source, version }) {
      await tx.update(stockCounts).set({ qty, note, source, version, ...touched }).where(eq(stockCounts.id, id))
    },
    async cancel(id, version) {
      await tx.update(stockCounts).set({ status: 'cancelled', version, ...touched }).where(eq(stockCounts.id, id))
    },
    async records(date) {
      const rows = await tx
        .select({ at: auditLog.createdAt, name: members.fullName, role: members.role, action: auditLog.action, before: auditLog.before, after: auditLog.after, product: products.name })
        .from(stockCounts)
        .innerJoin(auditLog, and(eq(auditLog.entity, 'stock_count'), eq(auditLog.entityId, stockCounts.id)))
        .innerJoin(members, eq(members.id, auditLog.actorId))
        .innerJoin(products, eq(products.id, stockCounts.productId))
        .where(eq(stockCounts.countDate, date)).orderBy(desc(auditLog.id))
      return rows.map(({ at, name, role, action, before, after, product }) => ({
        at, by: { name, role }, cancelled: action === 'count.cancelled', before: before as AuditedCount | null, after: after as AuditedCount, name: product,
      }))
    },
  }
}
