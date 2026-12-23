import { inArray, sql } from 'drizzle-orm'
import type { Tx } from './client.ts'
import { products } from './schema.ts'

/**
 * Остаток каждой позиции на конец дня, без даты — по всем записям. Та же формула, что balanceAt в домене:
 * последний действующий пересчёт и движение после него. Общие примеры: packages/domain/test-data/balance.json.
 */
export async function balancesAt(tx: Tx, options: { date?: string; productIds?: string[] } = {}): Promise<Map<string, string>> {
  const { date, productIds } = options
  if (productIds?.length === 0) return new Map()
  const until = date ?? 'infinity'
  const rows = await tx.execute<{ id: string; balance: string }>(sql`
    select ${products.id} as id, trim_scale(coalesce(counted.qty, 0) + coalesce(moved.qty, 0))::text as balance
    from ${products}
    left join lateral (
      select qty, count_date from app.stock_counts
      where product_id = ${products.id} and status = 'active' and count_date <= ${until}::date
      order by count_date desc limit 1
    ) counted on true
    left join lateral (
      select sum(qty_in - qty_out) as qty from app.day_entries
      where product_id = ${products.id} and work_date <= ${until}::date
        and work_date > coalesce(counted.count_date, '-infinity'::date)
    ) moved on true
    ${productIds ? sql`where ${inArray(products.id, productIds)}` : sql``}`)
  return new Map(rows.map((row) => [row.id, row.balance]))
}
