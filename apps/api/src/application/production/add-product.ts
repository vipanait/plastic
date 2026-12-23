import { Product, type ProductDetails } from '@plastic/domain'
import { ApplicationError } from '../access/errors.ts'
import type { ProductionUnitOfWork } from './ports.ts'
import { type ProductDto, toAudit, toDto } from './product-dto.ts'

export const addProduct =
  (uow: ProductionUnitOfWork) =>
  async (actorId: string, details: ProductDetails): Promise<ProductDto> =>
    uow.run(async ({ products, audit }) => {
      const id = crypto.randomUUID()
      const product = Product.create(id, details, { sortOrder: await products.nextSortOrder(), createdBy: actorId })
      if ((await products.add(product)) === 'name_taken') throw new ApplicationError('PRODUCT_ALREADY_EXISTS')
      await audit.record({
        actor: { kind: 'member', id: actorId }, action: 'product.added', entity: 'product', entityId: id, before: null, after: toAudit(product),
      })
      return toDto({ product, hasEntries: false })
    })
