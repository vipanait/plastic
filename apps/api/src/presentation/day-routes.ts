import {
  type Day, type DayHistory, type Inks, dayHistoryQuerySchema, dayHistorySchema, type DayList, dayListSchema, dayParamsSchema, dayPeriodSchema, type DayStage, type DayStages, dayStageParamsSchema, type DayProduct, daySchema, errorSchema, markStageSchema, type Role, saveDaySchema, type StageMark,
} from '@plastic/contracts'
import type { DayHistoryDto } from '../application/production/day-history.ts'
import type { AuditedAmounts, StageInfo } from '../application/production/day-ports.ts'
import type { DayDto } from '../application/production/get-day.ts'
import type { DayListDto } from '../application/production/list-days.ts'
import type { SaveDayInput } from '../application/production/save-day.ts'
import { body, json } from './openapi.ts'
import type { createRouter } from './route.ts'

export interface DayDeps {
  listDays(role: Role, period?: { from: string; to: string }): Promise<DayListDto>
  getDay(role: Role, date: string): Promise<DayDto>
  saveDay(member: { id: string; role: Role }, date: string, input: SaveDayInput): Promise<DayDto>
  markStage(member: { id: string; role: Role }, date: string, stage: DayStage, mark: StageMark | null): Promise<DayDto>
  dayHistory(role: Role, date: string, productId?: string): Promise<DayHistoryDto>
}

const everyone = ['worker', 'admin'] as const
const failed = { default: json(errorSchema, 'Ошибка') }

/** Отметку «работы не было» числа отменяют, тогда и её автора показывать не нужно. */
const toStage = ({ status, filled, markedAt, markedBy }: StageInfo) => {
  const isMarked = status === 'done' || status === 'none'
  return { status, filled, marked_at: isMarked ? markedAt!.toISOString() : null, marked_by: isMarked ? markedBy : null }
}
const toStages = ({ roll, sablon, lem, raw, goods }: DayDto['stages']): DayStages =>
  ({ roll: toStage(roll), sablon: toStage(sablon), lem: toStage(lem), raw: toStage(raw), goods: toStage(goods) })

const toList = ({ today, firstOpen, days }: DayListDto): DayList => ({
  today, first_open: firstOpen,
  days: days.map((day) => ({ date: day.date, status: day.status, filled: day.filled, stages: toStages(day.stages), updated_at: day.updatedAt.toISOString(), updated_by: day.updatedBy })),
})

const toProduct = ({ product, sizeCode, stock, entry, usual }: DayDto['products'][number]): DayProduct => {
  const { id, kind, line, name, unit, kgPerPack, size, isPpPack, status } = product.state
  return {
    id, kind, line, name, unit, kg_per_pack: kgPerPack, size_code: sizeCode, size_mark: size?.mark ?? null, is_pp_pack: isPpPack, status,
    opening: stock.opening, count: stock.count,
    entry: entry && {
      in: entry.in, returned: entry.returned, out: entry.out, out_other: entry.outOther, out_reason: entry.outReason, in_is_auto: entry.inIsAuto,
      version: entry.version,
    },
    usual: {
      in_max: usual.inMax, in_count: usual.inCount, out_max: usual.outMax, out_count: usual.outCount,
      entries: usual.entries, in_filled: usual.inFilled, out_filled: usual.outFilled,
    },
  }
}

const toInks = ({ inkKg, thinnerL }: DayDto['inks']): Inks => ({ ink_kg: inkKg, thinner_l: thinnerL })
const readInks = ({ ink_kg, thinner_l }: Inks): DayDto['inks'] => ({ inkKg: ink_kg, thinnerL: thinner_l })
const toDay = ({ date, today, info, stages, inks, products }: DayDto): Day => ({
  date, today, updated_at: info?.updatedAt.toISOString() ?? null, updated_by: info?.updatedBy ?? null, stages: toStages(stages), inks: toInks(inks), products: products.map(toProduct),
})

/** Количества из журнала, без лишних полей. */
export const toAmounts = ({ in: income, returned, out, out_other, out_reason, in_is_auto }: AuditedAmounts) =>
  ({ in: income, returned, out, out_other, out_reason, in_is_auto })
const toHistory = ({ changes, counts, imported }: DayHistoryDto): DayHistory => ({
  imported,
  counts: counts.map(({ at, by, cancelled, before, after, name }) => ({
    at: at.toISOString(), by, product_id: after.product_id, name, cancelled, before: before?.qty ?? null, after: after.qty,
    previous_note: before?.note ?? null, note: after.note,
  })),
  changes: changes.map(({ at, by, items, inks }) => ({
    at: at.toISOString(), by, inks,
    items: items.map(({ productId, name, before, after, confirmed }) => ({ product_id: productId, name, before: toAmounts(before), after: toAmounts(after), confirmed })),
  })),
})

export function dayRoutes(route: ReturnType<typeof createRouter>, deps: DayDeps): void {
  route(
    everyone,
    {
      method: 'get', path: '/v1/days', summary: 'Дни с записями', request: { query: dayPeriodSchema },
      responses: { 200: json(dayListSchema, 'Дни за период'), ...failed },
    },
    async (c) => {
      const { from, to } = c.req.valid('query')
      return c.json(toList(await deps.listDays(c.get('member').role, from && to ? { from, to } : undefined)), 200)
    },
  )

  route(
    everyone,
    {
      method: 'get', path: '/v1/days/{date}', summary: 'Форма дня', request: { params: dayParamsSchema },
      responses: { 200: json(daySchema, 'Позиции, остатки и записи дня'), ...failed },
    },
    async (c) => c.json(toDay(await deps.getDay(c.get('member').role, c.req.valid('param').date)), 200),
  )

  route(
    everyone,
    {
      method: 'patch', path: '/v1/days/{date}', summary: 'Сохранить день', request: { params: dayParamsSchema, body: body(saveDaySchema) },
      responses: { 200: json(daySchema, 'Сохранено, день прочитан заново'), ...failed },
    },
    async (c) => {
      const { entries, confirmed, inks } = c.req.valid('json')
      const input: SaveDayInput = {
        entries: entries.map(({ product_id, version, out_other, out_reason, in_is_auto, ...rest }) => ({
          productId: product_id, version, amounts: { ...rest, outOther: out_other, outReason: out_reason, inIsAuto: in_is_auto },
        })),
        confirmed: confirmed.map(({ product_id, code, column }) => ({ productId: product_id, code, ...(column ? { column } : {}) })),
        ...(inks ? { inks: { before: readInks(inks.before), after: readInks(inks.after) } } : {}),
      }
      return c.json(toDay(await deps.saveDay(c.get('member'), c.req.valid('param').date, input)), 200)
    },
  )

  route(
    everyone,
    {
      method: 'put', path: '/v1/days/{date}/stages/{stage}', summary: 'Отметить этап дня', request: { params: dayStageParamsSchema, body: body(markStageSchema) },
      responses: { 200: json(daySchema, 'Отмечено, день прочитан заново'), ...failed },
    },
    async (c) => {
      const { date, stage } = c.req.valid('param')
      return c.json(toDay(await deps.markStage(c.get('member'), date, stage, c.req.valid('json').mark)), 200)
    },
  )

  route(
    everyone,
    {
      method: 'get', path: '/v1/days/{date}/history', summary: 'История изменений дня', request: { params: dayParamsSchema, query: dayHistoryQuerySchema },
      responses: { 200: json(dayHistorySchema, 'Сохранения дня от новых к старым'), ...failed },
    },
    async (c) => c.json(toHistory(await deps.dayHistory(c.get('member').role, c.req.valid('param').date, c.req.valid('query').product_id)), 200),
  )
}
