import { productSections, type ProductSection } from '@plastic/domain'
import type { ProductPart } from '@plastic/contracts'

export { sectionOf } from '@plastic/domain'

/** Разделы формы дня и отчётов по порядку. */
export const sectionKeys = productSections
export type SectionKey = ProductSection
export const sectionTitle = (key: SectionKey): string => (key === 'pop_ice' ? 'line.pop_ice' : `kind.${key}`)

/** Названия таблиц фабрики не переводятся. */
export const partNames: Readonly<Record<ProductPart, string>> = { lem: 'Mesin Lem', jenis: 'Jenis Barang', roll: 'Roll PP' }
