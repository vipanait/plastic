import { Product } from '@plastic/domain'
import { sql } from 'drizzle-orm'
import type { ImportPlan } from '../../application/production/import/build-plan.ts'
import { ImportProblem } from '../../application/production/import/sheets.ts'
import { balancesAt } from './balances.ts'
import type { Db, Tx } from './client.ts'
import { toRow } from './product-repository.ts'
import { dayEntries, imports, products, stockCounts, workDays } from './schema.ts'

export interface PersonData { entries: number; products: number; counts: number }

/** Сколько строк внесли или исправили люди. Перенос оставляет автора пустым, а версию первой. */
export async function countPersonData(db: Pick<Tx, 'execute'>): Promise<PersonData> {
  const [row] = await db.execute<Record<keyof PersonData, string>>(sql`select
    (select count(*) from app.day_entries where updated_by is not null or version > 1) as entries,
    (select count(*) from app.products where created_by is not null or version > 1) as products,
    (select count(*) from app.stock_counts where source = 'person' or version > 1) as counts`)
  return { entries: Number(row!.entries), products: Number(row!.products), counts: Number(row!.counts) }
}

/**
 * Удаляет все данные учёта и загружает план. Всё в одной транзакции: при любой ошибке остаются прежние данные.
 * confirmed — сколько введённых людьми строк человек согласился удалить.
 */
export async function replaceProduction(db: Db, plan: ImportPlan, checksums: string[], confirmed: PersonData): Promise<void> {
  await db.transaction(async (tx) => {
    // Пока идёт перенос, сайт ждёт: иначе чужая запись потерялась бы между проверкой и удалением.
    await tx.execute(sql`lock table app.products, app.work_days, app.day_entries, app.stock_counts, app.imports in access exclusive mode`)
    const now = await countPersonData(tx)
    if (now.entries !== confirmed.entries || now.products !== confirmed.products || now.counts !== confirmed.counts) {
      throw new ImportProblem(['Пока вы подтверждали, в базе появились новые данные. Запустите команду ещё раз'])
    }
    await tx.execute(sql`truncate app.imports, app.stock_counts, app.day_entries, app.work_days, app.products`)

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
    await tx.insert(imports).values({ id: crypto.randomUUID(), lastDate: plan.lastDate, checksums, entryCount: plan.entries.length })

    await verify(tx, plan)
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
    select to_char(work_date, 'YYYY-MM') || case when kind = 'lem' then ' lem' else ' jenis' end as key,
      trim_scale(sum(qty_in))::text || ' / ' || trim_scale(sum(qty_out))::text as total
    from app.day_entries join app.products on products.id = product_id group by 1`)
  const saved = new Map(months.map((row) => [row.key, row.total]))
  for (const { kind, month, in: income, out } of expected.months) {
    const [excel, inBase] = [`${income} / ${out}`, saved.get(`${month} ${kind}`)]
    if (excel !== inBase) problems.push(`${month} ${kind}: приход и расход в Excel ${excel}, в базе ${inBase ?? 'нет'}`)
  }
  if (problems.length > 0) throw new ImportProblem(['Данные в базе не сошлись с Excel, загрузка отменена:', ...problems])
}
