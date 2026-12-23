import { z } from '@hono/zod-openapi'
import { addProductSchema, errorSchema, type Product, productListSchema, productSchema, updateProductSchema } from '@plastic/contracts'
import type { ProductDto } from '../application/production/product-dto.ts'
import type { UpdateProductInput } from '../application/production/update-product.ts'
import { body, json } from './openapi.ts'
import type { createRouter } from './route.ts'

export interface ProductDeps {
  listProducts(): Promise<ProductDto[]>
  addProduct(actorId: string, details: Required<Pick<ProductDto, 'kind' | 'name' | 'line' | 'unit' | 'kgPerPack'>>): Promise<ProductDto>
  updateProduct(actorId: string, input: UpdateProductInput): Promise<ProductDto>
}

const managers = ['manager', 'admin'] as const
const failed = { default: json(errorSchema, 'Ошибка') }

const toProduct = (p: ProductDto): Product => ({
  id: p.id, kind: p.kind, name: p.name, line: p.line, unit: p.unit, kg_per_pack: p.kgPerPack, size_code: p.sizeCode,
  is_pp_pack: p.isPpPack, status: p.status, has_entries: p.hasEntries, version: p.version,
})

export function productRoutes(route: ReturnType<typeof createRouter>, deps: ProductDeps): void {
  route(
    managers,
    { method: 'get', path: '/v1/products', summary: 'Справочник продукции', responses: { 200: json(productListSchema, 'Все позиции'), ...failed } },
    async (c) => c.json({ products: (await deps.listProducts()).map(toProduct) }, 200),
  )

  route(
    managers,
    {
      method: 'post', path: '/v1/products', summary: 'Добавить позицию',
      request: { body: body(addProductSchema) },
      responses: { 201: json(productSchema, 'Добавлена'), ...failed },
    },
    async (c) => {
      const { kind, name, line = null, unit = 'kg', kg_per_pack = null } = c.req.valid('json')
      return c.json(toProduct(await deps.addProduct(c.get('member').id, { kind, name, line, unit, kgPerPack: kg_per_pack })), 201)
    },
  )

  route(
    managers,
    {
      method: 'patch', path: '/v1/products/{id}', summary: 'Изменить, скрыть или вернуть позицию',
      request: { params: z.object({ id: z.uuid() }), body: body(updateProductSchema) },
      responses: { 200: json(productSchema, 'Изменена'), ...failed },
    },
    async (c) => {
      const { version, status, kg_per_pack, ...rest } = c.req.valid('json')
      const details = Object.fromEntries(Object.entries({ ...rest, kgPerPack: kg_per_pack }).filter(([, value]) => value !== undefined))
      return c.json(toProduct(await deps.updateProduct(c.get('member').id, { id: c.req.valid('param').id, version, status, details })), 200)
    },
  )
}
