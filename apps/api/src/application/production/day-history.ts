import { checkDayOpen, type Role } from '@plastic/domain'
import type { CountRecord } from './count-ports.ts'
import type { AuditedAmounts, AuditedInks, DayRecord } from './day-ports.ts'
import { isLimited } from './list-days.ts'
import type { ProductionUnitOfWork } from './ports.ts'

export interface DayHistoryDto {
  /** От новых к старым. */
  changes: (Pick<DayRecord, 'at' | 'by'> & {
    items: { productId: string; name: string; before: AuditedAmounts; after: AuditedAmounts; confirmed: string[] }[]
    inks: { before: AuditedInks; after: AuditedInks } | null
  })[]
  /** Пересчёты склада за этот день, от новых к старым. */
  counts: CountRecord[]
  /** До первых правок здесь были числа из Excel: кто внёс их в файл, неизвестно. */
  imported: boolean
}

export const dayHistory =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (role: Role, date: string, productId?: string): Promise<DayHistoryDto> => {
    checkDayOpen(date, today(), isLimited(role))
    return uow.read(async ({ days, counts }) => {
      const wanted = (item: { product_id: string }) => !productId || item.product_id === productId
      const changes = (await days.records(date)).map(({ at, by, before, after, names }) => ({
        at, by,
        items: after.entries.filter(wanted).map((entry) => ({
          productId: entry.product_id, name: names[entry.product_id] ?? '',
          before: before.entries.find((item) => item.product_id === entry.product_id)!, after: entry,
          confirmed: [...new Set(after.confirmed.filter((item) => item.product_id === entry.product_id).map((item) => item.code))],
        })),
        inks: !productId && before.inks && after.inks ? { before: before.inks, after: after.inks } : null,
      })).filter((change) => change.items.length > 0 || change.inks)

      const first = new Map(changes.flatMap((change) => change.items).map((item) => [item.productId, item.before]))
      const changedImport = [...first.values()].some((before) => before.in !== '0' || before.out !== '0')
      const counted = (await counts.records(date)).filter((record) => wanted(record.after))
      return { changes, counts: counted, imported: changedImport || (await days.hasImported(date, productId)) }
    })
  }
