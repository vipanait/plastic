import { checkDayOpen, type DayStage, type Role, type StageMark } from '@plastic/domain'
import { type DayDto, readDay } from './get-day.ts'
import { isLimited } from './list-days.ts'
import type { ProductionUnitOfWork } from './ports.ts'

/** Отметка ничего не запирает: числа этапа можно менять и после неё (PRD-16). */
export const markStage =
  (uow: ProductionUnitOfWork, today: () => string) =>
  async (member: { id: string; role: Role }, date: string, stage: DayStage, mark: StageMark | null): Promise<DayDto> => {
    const now = today()
    checkDayOpen(date, now, isLimited(member.role))
    return uow.run(async ({ days, audit }) => {
      const { dayId, before } = await days.mark(date, member.id, stage, mark)
      if (before !== mark) {
        await audit.record({
          actor: { kind: 'member', id: member.id }, action: 'day.stage_marked', entity: 'work_day', entityId: dayId,
          before: { work_date: date, stage, mark: before }, after: { work_date: date, stage, mark },
        })
      }
      return readDay(days, date, now)
    })
  }
