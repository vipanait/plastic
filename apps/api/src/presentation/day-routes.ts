import { type Day, type DayList, dayListSchema, dayParamsSchema, dayPeriodSchema, type DayProduct, daySchema, errorSchema, type Role } from '@plastic/contracts'
import type { DayDto } from '../application/production/get-day.ts'
import type { DayListDto } from '../application/production/list-days.ts'
import { json } from './openapi.ts'
import type { createRouter } from './route.ts'

export interface DayDeps {
  listDays(role: Role, period?: { from: string; to: string }): Promise<DayListDto>
  getDay(role: Role, date: string): Promise<DayDto>
}

const everyone = ['worker', 'admin'] as const
const failed = { default: json(errorSchema, 'Ошибка') }

const toList = ({ today, firstOpen, days }: DayListDto): DayList => ({
  today, first_open: firstOpen,
  days: days.map((day) => ({ date: day.date, status: day.status, updated_at: day.updatedAt.toISOString(), updated_by: day.updatedBy })),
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

const toDay = ({ date, today, info, products }: DayDto): Day => ({
  date, today, updated_at: info?.updatedAt.toISOString() ?? null, updated_by: info?.updatedBy ?? null, products: products.map(toProduct),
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
}
