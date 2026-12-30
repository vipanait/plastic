import { Product } from '@plastic/domain'
import { sql } from 'drizzle-orm'
import type { ImportPlan } from '../../application/production/import/build-plan.ts'
import { ImportProblem } from '../../application/production/import/sheets.ts'
import { writeAudit } from './audit-log.ts'
import { balancesAt } from './balances.ts'
import type { Db, Tx } from './client.ts'
import { toRow } from './product-repository.ts'
import { dayEntries, imports, products, stockCounts, workDays } from './schema.ts'

export interface PersonData { entries: number; products: number; counts: number }

/** Связь пропала, когда база уже сохраняла данные: успела или нет, отсюда не узнать. */
export class ImportOutcomeUnknown extends Error {}

/** Сколько строк внесли или исправили люди. */
export const countPersonData = (db: Db): Promise<PersonData> => limited(db, countIn)

/**
 * Транзакция с ограничением ожидания: не ждёт занятую таблицу дольше 5 секунд, иначе за ней встал бы и сайт.
 * Если компьютер уснул посреди загрузки, база сама отменит её через минуту и снимет блокировку.
 */
const limited = <T>(db: Db, work: (tx: Tx) => Promise<T>): Promise<T> =>
  db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('lock_timeout', '5s', true), set_config('idle_in_transaction_session_timeout', '60s', true)`)
    return work(tx)
  })

/** Перенос оставляет автора пустым, а версию первой. */
async function countIn(tx: Tx): Promise<PersonData> {
  const [row] = await tx.execute<Record<keyof PersonData, string>>(sql`select
    (select count(*) from app.day_entries where updated_by is not null or version > 1)
      + (select count(*) from app.work_days where ink_kg > 0 or thinner_l > 0)
      + (select count(*) from app.day_stages where mark is not null) as entries,
    (select count(*) from app.products where created_by is not null or version > 1) as products,
    (select count(*) from app.stock_counts where source = 'person' or version > 1) as counts`)
  return { entries: Number(row!.entries), products: Number(row!.products), counts: Number(row!.counts) }
}

/**
 * Удаляет все данные учёта и загружает план. Всё в одной транзакции: при любой ошибке остаются прежние данные.
 * confirmed — сколько введённых людьми строк человек согласился удалить.
 */
export async function replaceProduction(db: Db, plan: ImportPlan, checksums: string[], confirmed: PersonData): Promise<void> {
  let ready = false
  await limited(db, async (tx) => {
    // Пока идёт перенос, сайт ждёт: иначе чужая запись потерялась бы между проверкой и удалением.
    await tx.execute(sql`lock table app.products, app.work_days, app.day_stages, app.day_entries, app.stock_counts, app.imports in access exclusive mode`)
    const now = await countIn(tx)
    if (now.entries !== confirmed.entries || now.products !== confirmed.products || now.counts !== confirmed.counts) {
      throw new ImportProblem(['Пока вы подтверждали, в базе появились новые данные. Запустите команду ещё раз'])
    }
    await tx.execute(sql`truncate app.imports, app.stock_counts, app.day_entries, app.day_stages, app.work_days, app.products`)

    await insertAll(plan.products, (rows) =>
      tx.insert(products).values(rows.map((state) => ({ ...toRow(Product.restore(state)), id: state.id, isPpPack: state.isPpPack, sortOrder: state.sortOrder }))))
    await insertAll([...new Set(plan.entries.map((entry) => entry.date))], (rows) => tx.insert(workDays).values(rows.map((workDate) => ({ workDate }))))
    await insertAll(plan.entries, (rows) =>
      tx.insert(dayEntries).values(rows.map((entry) => ({
        productId: entry.productId, workDate: entry.date, qtyIn: entry.in, qtyOut: entry.out, inIsAuto: entry.inIsAuto,
      }))))
    await insertAll(plan.counts, (rows) =>
      tx.insert(stockCounts).values(rows.map(({ productId, date, qty, note }) => ({
        id: crypto.randomUUID(), productId, countDate: date, qty, note, source: 'import' as const,
      }))))
    const id = crypto.randomUUID()
    await tx.insert(imports).values({ id, lastDate: plan.lastDate, checksums, entryCount: plan.entries.length })

    await verify(tx, plan)
    await writeAudit(tx, {
      actor: { kind: 'system' }, action: 'production.imported', entity: 'import', entityId: id,
      // Сколько введённых людьми строк удалено.
      before: { ...confirmed },
      after: { last_date: plan.lastDate, products: plan.products.length, entries: plan.entries.length, counts: plan.counts.length, checksums },
    })
    ready = true
  }).catch((error: unknown) => {
    throw ready ? new ImportOutcomeUnknown('commit', { cause: error }) : error
  })
}

/** Postgres принимает не больше 65 535 значений в одном запросе. */
async function insertAll<T>(rows: readonly T[], insert: (part: T[]) => Promise<unknown>): Promise<void> {
  for (let start = 0; start < rows.length; start += 2000) await insert(rows.slice(start, start + 2000))
}

/** Сравнивает базу с числами прямо из Excel. */
async function verify(tx: Tx, { products: list, lastDate, expected }: ImportPlan): Promise<void> {
  const problems: string[] = []
  const names = new Map(list.map((product) => [product.id, product.name]))
  const balances = await balancesAt(tx, { date: lastDate })
  for (const [id, excel] of expected.balances) {
    const saved = balances.get(id)
    // То же допустимое округление, что в плане: 0,05.
    if (saved === undefined || Math.round(Math.abs(Number(saved) - Number(excel)) * 100) > 5) {
      problems.push(`${names.get(id)}: остаток в Excel ${excel}, в базе ${saved ?? 'нет'}`)
    }
  }
  const months = await tx.execute<{ key: string; total: string }>(sql`
    select to_char(work_date, 'YYYY-MM') || case when kind in ('lem', 'roll') then ' ' || kind when line = 'pp' then ' pp' else ' jenis' end as key,
      trim_scale(sum(qty_in))::text || ' / ' || trim_scale(sum(qty_out))::text as total
    from app.day_entries join app.products on products.id = product_id group by 1`)
  const saved = new Map(months.map((row) => [row.key, row.total]))
  for (const { kind, month, in: income, out } of expected.months) {
    const [excel, inBase] = [`${income} / ${out}`, saved.get(`${month} ${kind}`)]
    if (excel !== inBase) problems.push(`${month} ${kind}: приход и расход в Excel ${excel}, в базе ${inBase ?? 'нет'}`)
  }
  if (problems.length > 0) throw new ImportProblem(['Данные в базе не сошлись с Excel, загрузка отменена:', ...problems])
}
