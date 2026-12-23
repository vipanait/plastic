import { compareProducts } from '@plastic/domain'
import type { ProductionUnitOfWork } from './ports.ts'
import { type ProductDto, toDto } from './product-dto.ts'

/** Активные и скрытые, в порядке формы дня. */
export const listProducts = (uow: ProductionUnitOfWork) => async (): Promise<ProductDto[]> => {
  const items = await uow.run(({ products }) => products.list())
  return items.sort((a, b) => compareProducts(a.product.state, b.product.state)).map(toDto)
}
