import { type DayStage, parseQuantity, Product, type ProductPart, productSize } from '@plastic/domain'
import { and, eq, getTableColumns, max, sql } from 'drizzle-orm'
import type { CatalogueItem, ProductRepository } from '../../application/production/ports.ts'
import { balancesAt } from './balances.ts'
import type { Tx } from './client.ts'
import { products } from './schema.ts'

type Row = typeof products.$inferSelect

/** Таблица фабрики. То же правило, что partOf в домене. */
export const productPart = sql<ProductPart>`case when app.products.kind = 'lem' then 'lem' when app.products.kind = 'roll' or app.products.line = 'pp' then 'roll' else 'jenis' end`

/** Этап дня. То же правило, что stageOf в домене. */
export const dayStage = sql<DayStage>`case
  when app.products.kind = 'lem' or (app.products.kind = 'waste' and app.products.line = 'pp' and app.products.name_normalized = 'BS PP LEM') then 'lem'
  when app.products.line = 'pp' and (app.products.kind = 'finished' or (app.products.kind = 'waste' and app.products.name_normalized = 'BS PP SABLON')) then 'sablon'
  when app.products.kind = 'roll' or app.products.line = 'pp' then 'roll'
  when app.products.kind in ('raw', 'semi') then 'raw' else 'goods' end`

// Имя таблицы написано полностью: Drizzle подставил бы просто id, а в stock_counts есть свой.
const hasEntries = sql<boolean>`(
  exists (select 1 from app.day_entries where product_id = app.products.id and (qty_in > 0 or qty_out > 0))
  or exists (select 1 from app.stock_counts where product_id = app.products.id and status = 'active')
)`

export const toProduct = (row: Row): Product =>
  Product.restore({
    id: row.id,
    kind: row.kind,
    name: row.name,
    nameNormalized: row.nameNormalized,
    line: row.line,
    unit: row.unit,
    kgPerPack: row.kgPerPack === null ? null : parseQuantity(row.kgPerPack),
    size: productSize(row.kind, row.name),
    isPpPack: row.isPpPack,
    sortOrder: row.sortOrder,
    status: row.status,
    version: row.version,
    createdBy: row.createdBy,
  })

const toItem = (row: Row & { hasEntries: boolean }): CatalogueItem => ({ hasEntries: row.hasEntries, product: toProduct(row) })

/** Поля таблицы, которые определяет описание позиции. */
export function toRow({ state }: Product) {
  const { kind, name, nameNormalized, line, unit, kgPerPack, status, size } = state
  return {
    kind, name, nameNormalized, line, unit, kgPerPack, status,
    sizeWidth: size?.width ?? null, sizeThickness: size?.thickness ?? null, sizeMark: size?.mark ?? null,
  }
}

export function createProductRepository(tx: Tx): ProductRepository {
  const select = () => tx.select({ ...getTableColumns(products), hasEntries }).from(products)
  return {
    list: async () => (await select()).map(toItem),

    async lock(id) {
      // Сначала блокировка, потом чтение: иначе записи, которых мы ждали, не попали бы в hasEntries.
      const locked = await tx.select({ id: products.id }).from(products).where(eq(products.id, id)).for('update')
      if (locked.length === 0) return null
      const [row] = await select().where(eq(products.id, id))
      return row ? toItem(row) : null
    },

    balance: async (id) => (await balancesAt(tx, { productIds: [id] })).get(id) ?? '0',

    async nextSortOrder() {
      const [row] = await tx.select({ last: max(products.sortOrder) }).from(products)
      return (row?.last ?? 0) + 1
    },

    async add(product) {
      const { id, isPpPack, sortOrder, createdBy } = product.state
      const added = await tx
        .insert(products)
        .values({ ...toRow(product), id, isPpPack, sortOrder, createdBy })
        .onConflictDoNothing({ target: products.nameNormalized })
        .returning({ id: products.id })
      return added.length === 1 ? 'added' : 'name_taken'
    },

    async save(product, expectedVersion) {
      try {
        const saved = await tx
          .update(products)
          .set({ ...toRow(product), version: expectedVersion + 1, updatedAt: sql`now()` })
          .where(and(eq(products.id, product.state.id), eq(products.version, expectedVersion)))
          .returning({ id: products.id })
        return saved.length === 1 ? 'saved' : 'version_conflict'
      } catch (error) {
        const { code, constraint_name } = ((error as Error).cause ?? {}) as { code?: string; constraint_name?: string }
        if (code === '23505' && constraint_name === 'products_name_normalized_key') return 'name_taken'
        throw error
      }
    },
  }
}
