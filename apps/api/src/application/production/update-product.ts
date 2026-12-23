import type { ProductDetails, ProductStatus } from '@plastic/domain'
import { ApplicationError } from '../access/errors.ts'
import type { ProductionUnitOfWork } from './ports.ts'
import { type ProductDto, toAudit, toDto } from './product-dto.ts'

export interface UpdateProductInput {
  id: string
  version: number
  details: Partial<ProductDetails>
  status?: ProductStatus | undefined
}

export const updateProduct =
  (uow: ProductionUnitOfWork) =>
  async (actorId: string, { id, version, details, status }: UpdateProductInput): Promise<ProductDto> =>
    uow.run(async ({ products, audit }) => {
      const item = await products.lock(id)
      if (!item) throw new ApplicationError('PRODUCT_NOT_FOUND')
      const { product, hasEntries } = item
      if (product.state.version !== version) throw new ApplicationError('VERSION_CONFLICT')

      const before = toAudit(product)
      product.edit(details, hasEntries)
      if (status === 'hidden' && product.state.status !== 'hidden') product.hide(await products.balance(id))
      if (status === 'active') product.show()

      const saved = await products.save(product, version)
      if (saved === 'name_taken') throw new ApplicationError('PRODUCT_ALREADY_EXISTS')
      if (saved === 'version_conflict') throw new ApplicationError('VERSION_CONFLICT')
      await audit.record({
        actor: { kind: 'member', id: actorId }, action: 'product.updated', entity: 'product', entityId: id, before, after: toAudit(product),
      })
      return { ...toDto(item), version: version + 1 }
    })
