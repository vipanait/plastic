import type { ProductDetails, ProductKind } from '@plastic/domain'

const kg = (kind: ProductKind, name: string) => ({ kind, line: 'pp' as const, name, unit: 'kg' as const, kgPerPack: null })

/** Рулоны с печатью, их продают без клеевой машины. В файле только итог за месяц, поэтому перенос заводит пустую позицию (PRD-16). */
export const printedRolls: ProductDetails = kg('finished', 'HASIL SABLON')

/** Сырьё и отходы рулонов. Порядок — как в форме дня (PRD-15). */
export const rollMaterials: readonly ProductDetails[] = [
  { kind: 'raw', line: 'pp', name: 'BIJI PPF', unit: 'pack', kgPerPack: '25' },
  kg('raw', 'PIGMENT NASO'), kg('raw', 'TALI PLASTIK'), kg('raw', 'BIJI PE CAMPUR'), kg('raw', 'LONGSONG PP'),
  kg('waste', 'BS PP BLOW'), kg('waste', 'BS PP LEM'), kg('waste', 'BS PP LONGSONG'), kg('waste', 'BS PP SABLON'), kg('waste', 'BS PP BONGGOLAN'), kg('waste', 'BS PE PACK'),
]
