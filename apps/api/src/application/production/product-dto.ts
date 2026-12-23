import { type ProductState, sizeCode } from '@plastic/domain'
import type { CatalogueItem } from './ports.ts'

export type ProductDto = Pick<ProductState, 'id' | 'kind' | 'name' | 'line' | 'unit' | 'kgPerPack' | 'isPpPack' | 'status' | 'version'> & {
  sizeCode: string | null
  hasEntries: boolean
}

export function toDto({ product, hasEntries }: CatalogueItem): ProductDto {
  const { id, kind, name, line, unit, kgPerPack, isPpPack, status, version, size } = product.state
  return { id, kind, name, line, unit, kgPerPack, isPpPack, status, version, sizeCode: size && sizeCode(size), hasEntries }
}

export function toAudit({ state }: CatalogueItem['product']): object {
  const { kind, name, line, unit, kgPerPack, status } = state
  return { kind, name, line, unit, kgPerPack, status }
}
