import { addDays, dayStatus, type DayStage, dayStages, emptyFilled, filledInks, type Inks, stageStatus, toQuantity, type Usual } from '@plastic/domain'
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, min, or, sql } from 'drizzle-orm'
import type { DayProduct, DayRecord, DayRepository } from '../../application/production/day-ports.ts'
import { emptyStages } from '../../application/production/get-day.ts'
import { balancesAt } from './balances.ts'
import type { Tx } from './client.ts'
import { dayStage, productPart, toProduct } from './product-repository.ts'
import { auditLog, dayEntries, dayStageMarks, members, products, stockCounts, workDays } from './schema.ts'

const filled = or(gt(dayEntries.qtyIn, '0'), gt(dayEntries.qtyOut, '0'))!
/** Приход PP PACK, который посчитала система, — не работа человека. */
const byHand = sql`(${dayEntries.qtyOut} > 0 or not ${dayEntries.inIsAuto})`
const inStage = (stage: DayStage) => {
  const printed = sql`${dayEntries.outReason} is not distinct from 'sablon'`
  // Рулон, который только печатали, вносил этап Sablon: работой Roll PP он не считается.
  const own = stage === 'sablon' ? sql`(${dayStage} = 'sablon' or ${printed})`
    : stage === 'roll' ? sql`(${dayStage} = 'roll' and not (${printed} and ${dayEntries.qtyIn} = 0 and ${dayEntries.qtyOut} = ${dayEntries.qtyOutOther}))`
    : sql`${dayStage} = ${stage}`
  return sql<number>`(count(*) filter (where ${own} and ${byHand}))::int`
}
/** По скольким последним записям видно, что для позиции обычно (PRD-7). */
const RECENT = 60

export function createDayRepository(tx: Tx): DayRepository {
  const info = () => tx.select({ date: workDays.workDate, updatedAt: workDays.updatedAt, updatedBy: members.fullName, inkKg: workDays.inkKg, thinnerL: workDays.thinnerL }).from(workDays).leftJoin(members, eq(members.id, workDays.updatedBy))

  const toInks = ({ inkKg, thinnerL }: Inks): Inks => ({ inkKg: toQuantity(inkKg), thinnerL: toQuantity(thinnerL) })

  const repository: DayRepository = {
    async list(from, to) {
      const between = and(gte(workDays.workDate, from), lte(workDays.workDate, to))
      const days = await info().where(between).orderBy(desc(workDays.workDate))
      const parts = await tx
        .select({
          date: dayEntries.workDate,
          lem: sql<number>`(count(*) filter (where ${productPart} = 'lem'))::int`,
          jenis: sql<number>`(count(*) filter (where ${productPart} = 'jenis' and ${byHand}))::int`,
          roll: sql<number>`(count(*) filter (where ${productPart} = 'roll'))::int`,
          imported: sql<boolean>`bool_or(${dayEntries.updatedBy} is null)`,
          stageRoll: inStage('roll'), stageSablon: inStage('sablon'), stageLem: inStage('lem'), stageRaw: inStage('raw'), stageGoods: inStage('goods'),
        })
        .from(dayEntries)
        .innerJoin(products, eq(products.id, dayEntries.productId))
        .where(and(gte(dayEntries.workDate, from), lte(dayEntries.workDate, to), filled))
        .groupBy(dayEntries.workDate)
      const byDate = new Map(parts.map(({ date, ...counts }) => [date, counts]))
      const marks = await tx
        .select({ date: dayStageMarks.workDate, stage: dayStageMarks.stage, mark: dayStageMarks.mark, at: dayStageMarks.updatedAt, by: members.fullName })
        .from(dayStageMarks).innerJoin(members, eq(members.id, dayStageMarks.updatedBy))
        .where(and(gte(dayStageMarks.workDate, from), lte(dayStageMarks.workDate, to), isNotNull(dayStageMarks.mark)))
      const firstRoll = await repository.firstRoll()
      return days.map(({ inkKg, thinnerL, ...day }) => {
        const inks = toInks({ inkKg, thinnerL })
        const own = byDate.get(day.date)
        const stages = emptyStages()
        const counts = own && { roll: own.stageRoll, sablon: own.stageSablon, lem: own.stageLem, raw: own.stageRaw, goods: own.stageGoods }
        for (const stage of dayStages) stages[stage].filled = counts?.[stage] ?? 0
        stages.sablon.filled += filledInks(inks)
        for (const { stage, mark, at, by } of marks.filter((item) => item.date === day.date)) Object.assign(stages[stage], { mark, markedAt: at, markedBy: by })
        for (const stage of dayStages) stages[stage].status = stageStatus(stages[stage])
        const progress = { filled: own ? { lem: own.lem, jenis: own.jenis, roll: own.roll } : emptyFilled, imported: own?.imported ?? false, stages }
        return { ...day, inks, ...progress, status: dayStatus(day.date, progress, firstRoll) }
      })
    },

    async firstRoll() {
      const [row] = await tx.select({ date: min(dayEntries.workDate) }).from(dayEntries).innerJoin(products, eq(products.id, dayEntries.productId)).where(and(filled, sql`${productPart} = 'roll'`))
      return row?.date ?? null
    },

    async info(date) {
      const [day] = await info().where(eq(workDays.workDate, date))
      return day ? { updatedAt: day.updatedAt, updatedBy: day.updatedBy, inks: toInks(day) } : null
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

    async lock(date, productIds) {
      // Всегда в порядке id, чтобы два сохранения не ждали друг друга. PP PACK зависит от всех размеров L, поэтому блокируется всегда.
      const locked = await tx
        .select({ id: products.id }).from(products)
        .where(or(inArray(products.id, productIds), products.isPpPack)).orderBy(asc(products.id)).for('update')
      return repository.read(date, locked.map((row) => row.id))
    },

    sizesL: (date) =>
      tx
        .select({ productId: dayEntries.productId, in: dayEntries.qtyIn }).from(dayEntries)
        .innerJoin(products, eq(products.id, dayEntries.productId))
        .where(and(eq(dayEntries.workDate, date), eq(products.sizeMark, 'L'))),

    async save(date, memberId, changes, inks) {
      const touched = { updatedBy: memberId, updatedAt: sql`now()` }
      const [day] = await tx
        .insert(workDays).values({ workDate: date, updatedBy: memberId, ...inks })
        .onConflictDoUpdate({ target: workDays.workDate, set: { ...touched, ...inks } }).returning({ id: workDays.id })
      for (const { line, after, version } of changes) {
        const values = {
          qtyIn: after.in, qtyReturned: after.returned, qtyOut: after.out, qtyOutOther: after.outOther, outReason: after.outReason,
          inIsAuto: after.inIsAuto, version,
        }
        await tx
          .insert(dayEntries).values({ productId: line.product.state.id, workDate: date, updatedBy: memberId, ...values })
          .onConflictDoUpdate({ target: [dayEntries.productId, dayEntries.workDate], set: { ...values, ...touched } })
      }
      return day!.id
    },

    async mark(date, memberId, stage, mark) {
      const touched = { updatedBy: memberId, updatedAt: sql`now()` }
      // Сначала строка дня: она же не даёт двум отметкам одного дня пройти одновременно.
      const [day] = await tx
        .insert(workDays).values({ workDate: date, updatedBy: memberId })
        .onConflictDoUpdate({ target: workDays.workDate, set: { workDate: date } }).returning({ id: workDays.id })
      const [old] = await tx.select({ mark: dayStageMarks.mark }).from(dayStageMarks).where(and(eq(dayStageMarks.workDate, date), eq(dayStageMarks.stage, stage)))
      const before = old?.mark ?? null
      if (before !== mark) {
        await tx.update(workDays).set(touched).where(eq(workDays.workDate, date))
        await tx
          .insert(dayStageMarks).values({ workDate: date, stage, mark, updatedBy: memberId })
          .onConflictDoUpdate({ target: [dayStageMarks.workDate, dayStageMarks.stage], set: { mark, ...touched } })
      }
      return { dayId: day!.id, before }
    },

    async records(date) {
      const rows = await tx
        .select({ at: auditLog.createdAt, name: members.fullName, role: members.role, before: auditLog.before, after: auditLog.after })
        .from(auditLog)
        .innerJoin(workDays, eq(workDays.id, auditLog.entityId))
        .innerJoin(members, eq(members.id, auditLog.actorId))
        .where(and(eq(auditLog.entity, 'work_day'), eq(auditLog.action, 'day.saved'), eq(workDays.workDate, date)))
        .orderBy(desc(auditLog.id))
      const records = rows.map(({ at, name, role, before, after }) => ({
        at, by: { name, role }, before: before as DayRecord['before'], after: after as DayRecord['after'],
      }))
      const ids = [...new Set(records.flatMap((record) => record.after.entries.map((entry) => entry.product_id)))]
      const named = ids.length === 0 ? [] : await tx.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, ids))
      const names = Object.fromEntries(named.map((product) => [product.id, product.name]))
      return records.map((record) => ({ ...record, names }))
    },

    async hasImported(date, productId) {
      const rows = await tx
        .select({ id: dayEntries.productId }).from(dayEntries)
        .where(and(eq(dayEntries.workDate, date), isNull(dayEntries.updatedBy), filled, productId ? eq(dayEntries.productId, productId) : undefined)).limit(1)
      return rows.length > 0
    },
  }
  return repository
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
