import { z } from '@hono/zod-openapi'
import { addStockCountSchema, changeStockCountSchema, errorSchema, type StockCount, stockCountQuerySchema, stockCountSchema } from '@plastic/contracts'
import type { CountInput, StockCountDto } from '../application/production/stock-counts.ts'
import { body, json } from './openapi.ts'
import type { createRouter } from './route.ts'

export interface CountDeps {
  getStockCount(productId: string, date: string): Promise<StockCountDto>
  addStockCount(memberId: string, input: CountInput & { productId: string; date: string }): Promise<StockCountDto>
  changeStockCount(memberId: string, id: string, version: number, change: CountInput | 'cancel'): Promise<StockCountDto>
}

const admins = ['admin'] as const
const failed = { default: json(errorSchema, 'Ошибка') }

const toCount = ({ expected, count }: StockCountDto): StockCount => ({
  expected, count: count && { id: count.id, qty: count.qty, note: count.note, source: count.source, version: count.version },
})

export function countRoutes(route: ReturnType<typeof createRouter>, deps: CountDeps): void {
  route(
    admins,
    {
      method: 'get', path: '/v1/stock-counts', summary: 'Остаток позиции по расчёту и пересчёт за день', request: { query: stockCountQuerySchema },
      responses: { 200: json(stockCountSchema, 'Остаток на конец дня'), ...failed },
    },
    async (c) => {
      const { product_id, date } = c.req.valid('query')
      return c.json(toCount(await deps.getStockCount(product_id, date)), 200)
    },
  )
  route(
    admins,
    {
      method: 'post', path: '/v1/stock-counts', summary: 'Исправить остаток по пересчёту склада', request: { body: body(addStockCountSchema) },
      responses: { 201: json(stockCountSchema, 'Пересчёт сохранён'), ...failed },
    },
    async (c) => {
      const { product_id, ...rest } = c.req.valid('json')
      return c.json(toCount(await deps.addStockCount(c.get('member').id, { productId: product_id, ...rest })), 201)
    },
  )
  route(
    admins,
    {
      method: 'patch', path: '/v1/stock-counts/{id}', summary: 'Изменить или отменить пересчёт',
      request: { params: z.object({ id: z.uuid() }), body: body(changeStockCountSchema) },
      responses: { 200: json(stockCountSchema, 'Остаток после изменения'), ...failed },
    },
    async (c) => {
      const change = c.req.valid('json')
      const { id } = c.req.valid('param')
      return c.json(toCount(await deps.changeStockCount(c.get('member').id, id, change.version, 'status' in change ? 'cancel' : { qty: change.qty, note: change.note })), 200)
    },
  )
}
