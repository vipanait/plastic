import { checkDayOpen, compareProducts, type Role, sizeCode } from '@plastic/domain'
import type { DayProduct, DayRepository, WorkDayInfo } from './day-ports.ts'
import { isLimited } from './list-days.ts'
import type { ProductionUnitOfWork } from './ports.ts'

export interface DayDto { date: string; today: string; info: WorkDayInfo | null; products: (DayProduct & { sizeCode: string | null })[] }

/** Просмотр ничего не создаёт: день появляется при первом сохранении. */
export const getDay =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (role: Role, date: string): Promise<DayDto> => {
    const now = today()
    checkDayOpen(date, now, isLimited(role))
    return uow.read(({ days }) => readDay(days, date, now))
  }

/** Всё для формы дня, в порядке её разделов. */
export async function readDay(days: DayRepository, date: string, today: string): Promise<DayDto> {
  const products = await days.read(date)
  products.sort((a, b) => compareProducts(a.product.state, b.product.state))
  const withCode = products.map((item) => ({ ...item, sizeCode: item.product.state.size && sizeCode(item.product.state.size) }))
  return { date, today, info: await days.info(date), products: withCode }
}
