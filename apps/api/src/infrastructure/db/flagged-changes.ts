import { type SQL, sql } from 'drizzle-orm'
import type { ChangeCursor, ChangeFilter, ChangeReason, FlaggedChange, ReportRepository } from '../../application/production/report-ports.ts'
import type { AuditedAmounts } from '../../application/production/day-ports.ts'
import type { Tx } from './client.ts'

/**
 * Необычные операции из журнала: одна строка — одна позиция в одном сохранении дня.
 * Причины: подтверждённые предупреждения и приход PP PACK, который человек поставил или изменил сам.
 */
const flagged = (from: string, to: string, { reason, productId }: ChangeFilter): SQL => sql`(
  select log.id as log_id, item.position::int as position, day.work_date::text as date, log.created_at as at, member.full_name as author, member.role,
    product.id as product_id, product.name, product.unit, product.kind, was.entry as before, item.entry as after, found.reasons
  from app.work_days day
  join app.audit_log log on log.entity = 'work_day' and log.entity_id = day.id and log.action = 'day.saved'
    -- Обычные сохранения отсекаются сразу: разбирать все их позиции за год было бы долго.
    and (log.after -> 'confirmed' <> '[]'::jsonb or log.after -> 'entries' @> any (
      select jsonb_build_array(jsonb_build_object('product_id', id, 'in_is_auto', false)) from app.products where is_pp_pack
    ))
  left join app.members member on member.id = log.actor_id
  cross join lateral jsonb_array_elements(log.after -> 'entries') with ordinality item(entry, position)
  join app.products product on product.id = (item.entry ->> 'product_id')::uuid
  left join lateral (
    select entry from jsonb_array_elements(log.before -> 'entries') old(entry) where entry ->> 'product_id' = item.entry ->> 'product_id' limit 1
  ) was on true
  cross join lateral (
    select jsonb_agg(jsonb_build_object('code', code, 'column', side) order by code, side) as reasons from (
      select distinct issue ->> 'code' as code, issue ->> 'column' as side from jsonb_array_elements(log.after -> 'confirmed') confirmed(issue)
      where issue ->> 'product_id' = item.entry ->> 'product_id' and issue ->> 'code' in ('UNUSUALLY_LARGE', 'UNUSUAL_COLUMN', 'NOT_ENOUGH_STOCK')
      union all
      select 'PP_PACK_EDITED', null
      where product.is_pp_pack and not (item.entry ->> 'in_is_auto')::boolean
        and ((was.entry ->> 'in_is_auto')::boolean or (was.entry ->> 'in')::numeric <> (item.entry ->> 'in')::numeric)
    ) all_reasons
  ) found
  where day.work_date between ${from}::date and ${to}::date and found.reasons is not null
    ${productId ? sql`and product.id = ${productId}::uuid` : sql``}
    ${reason ? sql`and exists (select 1 from jsonb_array_elements(found.reasons) one(value) where value ->> 'code' = ${reason})` : sql``}
) flagged`

interface Row extends Record<string, unknown> {
  log_id: string; position: number; date: string; at: string | Date; author: string | null; role: 'worker' | 'admin' | null
  product_id: string; name: string; unit: FlaggedChange['product']['unit']; kind: FlaggedChange['product']['kind']
  before: AuditedAmounts; after: AuditedAmounts; reasons: { code: ChangeReason; column: 'in' | 'out' | null }[]
}

export const createFlaggedChanges = (tx: Tx): Pick<ReportRepository, 'changes' | 'countChanges' | 'changedProducts'> => ({
  async changes(from: string, to: string, filter: ChangeFilter, limit: number, after?: ChangeCursor) {
    const rows = await tx.execute<Row>(sql`
      select * from ${flagged(from, to, filter)}
      ${after ? sql`where log_id < ${after.log} or (log_id = ${after.log} and position > ${after.position})` : sql``}
      order by log_id desc, position limit ${limit}`)
    return rows.map(({ log_id, position, date, at, author, role, product_id, name, unit, kind, before, after: entry, reasons }) => ({
      cursor: { log: Number(log_id), position }, date, at: new Date(at), by: author !== null && role !== null ? { name: author, role } : null,
      product: { id: product_id, name, unit, kind }, reasons, before, after: entry,
    }))
  },
  async countChanges(from, to, filter) {
    const [row] = await tx.execute<{ count: number }>(sql`select count(*)::int as count from ${flagged(from, to, filter)}`)
    return row!.count
  },
  async changedProducts(from, to) {
    const rows = await tx.execute<{ id: string; name: string }>(sql`select distinct product_id as id, name from ${flagged(from, to, {})} order by name`)
    return rows.map(({ id, name }) => ({ id, name }))
  },
})
