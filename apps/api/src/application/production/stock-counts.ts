import { checkDayOpen, toQuantity } from '@plastic/domain'
import { ApplicationError } from '../access/errors.ts'
import type { AuditedCount, StockCountRepository, StockCountState } from './count-ports.ts'
import type { ProductionUnitOfWork, ProductRepository } from './ports.ts'

export interface StockCountDto { expected: string; count: StockCountState | null }
export interface CountInput { qty: string; note: string | null }

export const getStockCount =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (productId: string, date: string): Promise<StockCountDto> => {
    checkDayOpen(date, today(), false)
    return uow.read(({ counts }) => read(counts, productId, date))
  }

export const addStockCount =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (memberId: string, { productId, date, ...raw }: CountInput & { productId: string; date: string }): Promise<StockCountDto> => {
    checkDayOpen(date, today(), false)
    const input = clean(raw)
    return uow.run(async ({ products, counts, audit }) => {
      await lockVisible(products, productId)
      const existing = await counts.find(productId, date)
      if (existing && !same(existing, input)) throw new ApplicationError('VERSION_CONFLICT')
      if (!existing) {
        const count: StockCountState = { id: crypto.randomUUID(), productId, date, ...input, source: 'person', version: 1 }
        await counts.add(count, memberId)
        await audit.record({ actor: { kind: 'member', id: memberId }, action: 'count.saved', entity: 'stock_count', entityId: count.id, before: null, after: toAudit(count) })
      }
      return read(counts, productId, date)
    })
  }

export const changeStockCount =
  (uow: ProductionUnitOfWork) =>
  async (memberId: string, id: string, version: number, change: CountInput | 'cancel'): Promise<StockCountDto> => {
    const input = change === 'cancel' ? null : clean(change)
    return uow.run(async ({ products, counts, audit }) => {
      const found = await counts.findById(id)
      if (!found) throw new ApplicationError('COUNT_NOT_FOUND')
      await lockVisible(products, found.productId)
      // До блокировки пересчёт мог измениться.
      const before = await counts.findById(id)
      if (!before) throw new ApplicationError('COUNT_NOT_FOUND')
      const { productId, date } = before
      // Ответ на такую же правку мог потеряться.
      if (input && before.version === version + 1 && same(before, input)) return read(counts, productId, date)
      if (before.version !== version) throw new ApplicationError('VERSION_CONFLICT')

      const after: StockCountState = { ...before, ...input, source: 'person', version: version + 1 }
      if (input) await counts.save(after)
      else await counts.cancel(id, version + 1)
      await audit.record({
        actor: { kind: 'member', id: memberId }, action: input ? 'count.saved' : 'count.cancelled', entity: 'stock_count', entityId: id,
        before: toAudit(before), after: toAudit(after),
      })
      return read(counts, productId, date)
    })
  }

const read = async (counts: StockCountRepository, productId: string, date: string): Promise<StockCountDto> => ({
  expected: await counts.expected(productId, date), count: await counts.find(productId, date),
})

const clean = ({ qty, note }: CountInput): CountInput => ({ qty: toQuantity(qty), note: note?.trim() || null })
const same = (a: CountInput, b: CountInput) => a.qty === b.qty && a.note === b.note

/** Блокирует позицию, чтобы остаток не менялся одновременно с записью дня. У скрытой позиции остаток всегда ноль. */
async function lockVisible(products: ProductRepository, id: string): Promise<void> {
  const item = await products.lock(id)
  if (!item) throw new ApplicationError('PRODUCT_NOT_FOUND')
  if (item.product.state.status === 'hidden') throw new ApplicationError('PRODUCT_HIDDEN')
}

const toAudit = ({ productId, date, qty, note }: StockCountState): AuditedCount => ({ product_id: productId, date, qty, note })
