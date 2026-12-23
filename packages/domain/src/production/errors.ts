export type ProductionErrorCode =
  | 'INVALID_QUANTITY'
  | 'INVALID_SIZE'
  | 'INVALID_PRODUCT_NAME'
  | 'INVALID_PRODUCT'
  | 'PRODUCT_HAS_ENTRIES'
  | 'PRODUCT_HAS_BALANCE'
  | 'PP_PACK_REQUIRED'
  | 'INVALID_PARTS'
  | 'DATE_IN_FUTURE'
  | 'DAY_CLOSED'

export type ProductField = 'kind' | 'name' | 'line' | 'unit' | 'kg_per_pack'

export class ProductionError extends Error {
  readonly code: ProductionErrorCode
  /** Поле, к которому относится ошибка, если оно одно. */
  readonly field: ProductField | null

  constructor(code: ProductionErrorCode, field: ProductField | null = null) {
    super(code)
    this.name = 'ProductionError'
    this.code = code
    this.field = field
  }
}
