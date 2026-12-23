import { addDays, checkDayOpen, type DayStatus, firstOpenDay, type Role, WORKER_DAYS } from '@plastic/domain'
import type { WorkDayInfo } from './day-ports.ts'
import type { ProductionUnitOfWork } from './ports.ts'

/** Работнику открыты только последние дни (PRD-8). */
export const isLimited = (role: Role): boolean => role === 'worker'

export interface DayListDto { today: string; firstOpen: string | null; days: (WorkDayInfo & { date: string; status: DayStatus })[] }

export const listDays =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (role: Role, period?: { from: string; to: string }): Promise<DayListDto> => {
    const now = today()
    const { from, to } = period ?? { from: addDays(now, 1 - WORKER_DAYS), to: now }
    checkDayOpen(from, now, isLimited(role))
    return { today: now, firstOpen: firstOpenDay(now, isLimited(role)), days: await uow.run(({ days }) => days.list(from, to)) }
  }
