import type { ProductDetails, ProductKind, ProductLine } from '@plastic/domain'

const kg = (kind: ProductKind, line: ProductLine | null, names: string[]) => names.map((name) => ({ kind, line, name, unit: 'kg' as const, kgPerPack: null }))
const packs = (line: ProductLine, weights: Record<string, string>) =>
  Object.entries(weights).map(([name, kgPerPack]) => ({ kind: 'finished' as const, line, name, unit: 'pack' as const, kgPerPack }))

/** Чего нет в Excel: раздел, линия и вес упаковки. Порядок — как в форме дня (PRD-11). */
export const jenisBarang: readonly ProductDetails[] = [
  ...kg('raw', null, ['BIJI PPY', 'BIJI BOKER', 'PE PACK', 'PP PACK', 'PIGMENT T/N', 'PIGMENT WARNA', 'PIGMENT HITAM', 'PIGMENT V']),
  ...kg('semi', 'flexible', ['PUTIH LURUS UNTUK BENDING', 'HITAM LURUS UNTUK BENDING', 'WARNA LURUS UNTUK BENDING']),
  ...kg('semi', 'warna', ['PUTIH KILOAN 6', 'WARNA KILOAN 6', 'WARNA KILOAN 5']),
  ...kg('semi', 'pop_ice', [
    'POP ICE KILOAN 5', 'POP ICE KILOAN 8', 'POP ICE KILOAN 8 HITAM', 'POP ICE KILOAN 10', 'POP ICE KILOAN 10 HITAM', 'POP ICE KILOAN 12',
    'POP ICE KILOAN 12 HITAM',
  ]),
  ...kg('finished', 'flexible', ['FLEXIBLE KILOAN', 'FLEXIBLE KILOAN HITAM', 'FLEXIBLE KILOAN WARNA']),
  ...packs('flexible', {
    'FLEXIBLE BUNGKUS 3.0': '3', 'FLEXIBLE BUNGKUS 2.5': '2.5', 'FLEXIBLE BUNGKUS 2.5 HITAM': '2.5', 'FLEXIBLE BUNGKUS 2.5 WARNA': '2.5',
  }),
  ...packs('warna', { 'WARNA KECIL': '2.2', 'WARNA MEDIUM': '3.4', 'WARNA MEDIUM 3.1': '3.1', 'WARNA BESAR 4.5': '4.5', 'WARNA BESAR 5': '5.35' }),
  ...kg('finished', null, ['W PACK 1KG']),
  ...packs('pop_ice', {
    'POP ICE BAL 5': '4', 'POP ICE BAL 8': '4', 'POP ICE BAL 8 HITAM': '4', 'POP ICE BAL 10': '4', 'POP ICE BAL 10 HITAM': '4', 'POP ICE BAL 12': '4',
    'POP ICE BAL 12 HITAM': '4',
  }),
  ...kg('waste', null, ['BS', 'BONGGOLAN']),
]

export const PP_PACK = 'PP PACK'

/** Описки в названиях размеров. Ждём подтверждения бизнеса. */
export const sizeAliases: Readonly<Record<string, string>> = { '12X27X0.8': '12X28X0.8' }

const lookAlikes: Readonly<Record<string, string>> = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X' }
/** Заменяет русские буквы, которые не отличить от латинских. */
export const latin = (text: string): string => text.toUpperCase().replace(/[АВЕКМНОРСТХ]/g, (letter) => lookAlikes[letter]!)

/** Приводит название из Jenis Barang к виду из таблицы выше. */
export const cleanJenisName = (raw: string): string =>
  latin(raw).trim().replace(/\s+/g, ' ').replace(/,/g, '.').replace(/\bHTAM\b/g, 'HITAM')
