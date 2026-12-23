import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'
import { compareSizes, parseSize, type Size } from './size.ts'

/** Порядок разделов такой же, как в форме дня. */
export const productKinds = ['lem', 'raw', 'semi', 'finished', 'waste'] as const
export type ProductKind = (typeof productKinds)[number]
export const productLines = ['flexible', 'warna', 'pop_ice'] as const
export type ProductLine = (typeof productLines)[number]
export const productUnits = ['kg', 'pack'] as const
export type ProductUnit = (typeof productUnits)[number]
export const productStatuses = ['active', 'hidden'] as const
export type ProductStatus = (typeof productStatuses)[number]

const MAX_NAME_LENGTH = 80
const MAX_KG_PER_PACK = 10_000

export interface ProductDetails {
  kind: ProductKind
  name: string
  /** Связывает заготовку с готовой продукцией. Пусто — позиция не участвует в переработке. */
  line: ProductLine | null
  unit: ProductUnit
  kgPerPack: string | null
}

export interface ProductState extends ProductDetails {
  id: string
  nameNormalized: string
  size: Size | null
  /** Приход этой позиции считается из размеров L. */
  isPpPack: boolean
  sortOrder: number
  status: ProductStatus
  version: number
  createdBy: string | null
}

export class Product {
  #state: ProductState

  private constructor(state: ProductState) {
    this.#state = state
  }

  static create(id: string, details: ProductDetails, options: { sortOrder: number; createdBy: string | null; isPpPack?: boolean }): Product {
    const { sortOrder, createdBy, isPpPack = false } = options
    return new Product({ id, ...check(details), isPpPack, sortOrder, status: 'active', version: 1, createdBy })
  }

  static restore(state: ProductState): Product {
    return new Product({ ...state })
  }

  get state(): Readonly<ProductState> {
    return this.#state
  }

  /** У позиции с записями меняется только название: остальное изменило бы прошлые отчёты (PRD-9). */
  edit(change: Partial<ProductDetails>, hasEntries: boolean): void {
    const { kind, name, line, unit, kgPerPack } = this.#state
    const next = check({ kind, name, line, unit, kgPerPack, ...change })
    if (hasEntries) {
      if (next.kind !== kind) throw new ProductionError('PRODUCT_HAS_ENTRIES', 'kind')
      if (next.line !== line) throw new ProductionError('PRODUCT_HAS_ENTRIES', 'line')
      if (next.unit !== unit) throw new ProductionError('PRODUCT_HAS_ENTRIES', 'unit')
      if (next.kgPerPack !== kgPerPack) throw new ProductionError('PRODUCT_HAS_ENTRIES', 'kg_per_pack')
      const before = this.#state.size
      const after = next.size
      if (before?.width !== after?.width || before?.thickness !== after?.thickness || before?.mark !== after?.mark) {
        throw new ProductionError('PRODUCT_HAS_ENTRIES', 'name')
      }
    }
    this.#state = { ...this.#state, ...next }
  }

  /** Остаток строкой, как его отдаёт база. */
  hide(balance: string): void {
    if (!new Decimal(balance).isZero()) throw new ProductionError('PRODUCT_HAS_BALANCE')
    this.#state = { ...this.#state, status: 'hidden' }
  }

  show(): void {
    this.#state = { ...this.#state, status: 'active' }
  }
}

export function compareProducts(a: ProductState, b: ProductState): number {
  const byKind = productKinds.indexOf(a.kind) - productKinds.indexOf(b.kind)
  if (byKind !== 0) return byKind
  return a.size && b.size ? compareSizes(a.size, b.size) : a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
}

function check(details: ProductDetails): ProductDetails & Pick<ProductState, 'nameNormalized' | 'size'> {
  const { kind, line, unit } = details
  if (kind === 'lem') {
    if (line !== null) throw new ProductionError('INVALID_PRODUCT', 'line')
    if (unit !== 'kg') throw new ProductionError('INVALID_PRODUCT', 'unit')
  }
  if (line !== null && kind !== 'semi' && kind !== 'finished') throw new ProductionError('INVALID_PRODUCT', 'line')
  const kgPerPack = checkWeight(unit, details.kgPerPack)
  const size = kind === 'lem' ? parseSize(details.name) : null
  const name = size?.name ?? parseProductName(details.name)
  return { kind, name, nameNormalized: name.toUpperCase(), line, unit, kgPerPack, size }
}

function checkWeight(unit: ProductUnit, raw: string | null): string | null {
  if (unit === 'kg' && raw === null) return null
  if (unit === 'kg' || raw === null || !/^\d+(\.\d+)?$/.test(raw)) throw new ProductionError('INVALID_PRODUCT', 'kg_per_pack')
  const weight = new Decimal(raw)
  if (weight.isZero() || weight.gte(MAX_KG_PER_PACK) || weight.decimalPlaces() > 2) throw new ProductionError('INVALID_PRODUCT', 'kg_per_pack')
  return weight.toFixed()
}

function parseProductName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name === '' || name.length > MAX_NAME_LENGTH) throw new ProductionError('INVALID_PRODUCT_NAME', 'name')
  return name
}
