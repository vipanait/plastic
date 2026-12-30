import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'
import { compareSizes, parseRoll, parseSize, type Size } from './size.ts'

/** Порядок разделов формы дня: productSections. */
export const productKinds = ['lem', 'raw', 'semi', 'finished', 'waste', 'roll'] as const
export type ProductKind = (typeof productKinds)[number]
/** pp — сырьё, печать на рулонах и отходы производства рулонов, остальные линии связывают заготовки с готовой продукцией. */
export const productLines = ['flexible', 'warna', 'pop_ice', 'pp'] as const
export type ProductLine = (typeof productLines)[number]
export const productUnits = ['kg', 'pack'] as const
export type ProductUnit = (typeof productUnits)[number]
export const productStatuses = ['active', 'hidden'] as const
export type ProductStatus = (typeof productStatuses)[number]

const MAX_NAME_LENGTH = 80
/** Меньше тысячи, чтобы «3.125», прочитанное как 3125, не прошло молча. */
const MAX_KG_PER_PACK = 1000

export interface ProductDetails {
  kind: ProductKind
  name: string
  /** Связывает заготовку с готовой продукцией. Пусто — позиция не участвует в переработке. pp не бывает у заготовок. */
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
    // Приход PP PACK считается из размеров L, без неё форма дня была бы неполной.
    if (this.#state.isPpPack) throw new ProductionError('PP_PACK_REQUIRED')
    if (!new Decimal(balance).isZero()) throw new ProductionError('PRODUCT_HAS_BALANCE')
    this.#state = { ...this.#state, status: 'hidden' }
  }

  show(): void {
    this.#state = { ...this.#state, status: 'active' }
  }
}

export function compareProducts(a: ProductState, b: ProductState): number {
  const bySection = productSections.indexOf(sectionOf(a)) - productSections.indexOf(sectionOf(b))
  if (bySection !== 0) return bySection
  return a.size && b.size ? compareSizes(a.size, b.size) : a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
}

/** Разделы формы дня и отчётов по порядку (PRD-9, PRD-15). */
export const productSections = ['lem', 'raw', 'semi', 'finished', 'pop_ice', 'waste', 'roll', 'pp_finished', 'pp_raw', 'pp_waste'] as const
export type ProductSection = (typeof productSections)[number]
type Placed = Pick<ProductDetails, 'kind' | 'line'>
export const sectionOf = ({ kind, line }: Placed): ProductSection =>
  (kind === 'finished' && line === 'pop_ice' ? 'pop_ice' : line === 'pp' ? (kind === 'raw' ? 'pp_raw' : kind === 'finished' ? 'pp_finished' : 'pp_waste') : kind)

/** Таблица фабрики, к которой относится позиция: Mesin Lem, Jenis Barang или Roll PP. */
export const productParts = ['lem', 'jenis', 'roll'] as const
export type ProductPart = (typeof productParts)[number]
export const partOf = ({ kind, line }: Placed): ProductPart => (kind === 'lem' ? 'lem' : kind === 'roll' || line === 'pp' ? 'roll' : 'jenis')

function check(details: ProductDetails): ProductDetails & Pick<ProductState, 'nameNormalized' | 'size'> {
  const { kind, line, unit } = details
  const isSize = kind === 'lem' || kind === 'roll'
  if (isSize) {
    if (line !== null) throw new ProductionError('INVALID_PRODUCT', 'line')
    if (unit !== 'kg') throw new ProductionError('INVALID_PRODUCT', 'unit')
  }
  const lineKinds: readonly ProductKind[] = line === 'pp' ? ['raw', 'finished', 'waste'] : ['semi', 'finished']
  if (line !== null && !lineKinds.includes(kind)) throw new ProductionError('INVALID_PRODUCT', 'line')
  const kgPerPack = checkWeight(unit, details.kgPerPack)
  const size = productSize(kind, details.name)
  const name = size?.name ?? parseProductName(details.name)
  return { kind, name, nameNormalized: name.toUpperCase(), line, unit, kgPerPack, size }
}

/** Размер, который написан в названии. Пусто у остальных позиций. */
export const productSize = (kind: ProductKind, name: string): Size | null => (kind === 'lem' ? parseSize(name) : kind === 'roll' ? parseRoll(name) : null)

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
