import type { ProductKind, ProductLine } from '@plastic/contracts'

/** Разделы формы дня и отчётов по порядку. Pop Ice — отдельный раздел внутри готовой продукции. */
export const sectionKeys = ['lem', 'raw', 'semi', 'finished', 'pop_ice', 'waste'] as const
export type SectionKey = (typeof sectionKeys)[number]

export const sectionOf = ({ kind, line }: { kind: ProductKind; line: ProductLine | null }): SectionKey => (kind === 'finished' && line === 'pop_ice' ? 'pop_ice' : kind)
export const sectionTitle = (key: SectionKey): string => (key === 'pop_ice' ? 'line.pop_ice' : `kind.${key}`)
