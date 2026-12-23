import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'

export const sizeMarks = ['L', 'PP'] as const
export type SizeMark = (typeof sizeMarks)[number]

/** Размер Mesin Lem. Все части определяются из названия. */
export interface Size {
  name: string
  width: string
  height: string
  /** Пусто, если толщина в названии не указана. */
  thickness: string | null
  mark: SizeMark | null
}

const pattern = /^(\d{1,4}(?:\.\d{1,2})?)X(\d{1,4}(?:\.\d{1,2})?)(?:X(0\.\d{1,2}))?\s*(L|PP)?$/

export function parseSize(raw: string): Size {
  // Пробел внутри чисел — ошибка: иначе «10X20 0.8» молча стало бы размером 10X200.8.
  const text = raw.trim().toUpperCase().replace(/[Х*×]/g, 'X').replace(/,/g, '.').replace(/\s*X\s*/g, 'X')
  const parts = pattern.exec(text)
  if (!parts) throw new ProductionError('INVALID_SIZE', 'name')
  const [width, height, thickness] = [parts[1], parts[2], parts[3]].map((part) => (part === undefined ? null : new Decimal(part)))
  if (width!.isZero() || height!.isZero() || thickness?.isZero()) throw new ProductionError('INVALID_SIZE', 'name')
  const mark = (parts[4] as SizeMark | undefined) ?? null
  const dimensions = [width, height, thickness].filter((part) => part != null).map((part) => part!.toFixed())
  return {
    name: dimensions.join('X') + (mark ? ` ${mark}` : ''),
    width: width!.toFixed(),
    height: height!.toFixed(),
    thickness: thickness?.toFixed() ?? null,
    mark,
  }
}

/** Код из итогов Excel: ширина и цифры толщины. Без толщины считается 0.3 (PRD-6). */
export const sizeCode = ({ width, thickness }: Pick<Size, 'width' | 'thickness'>): string =>
  width + (thickness ?? '0.3').replace('0.', '')

export function compareSizes(a: Size, b: Size): number {
  const key = (size: Size) => [Number(size.width), Number(size.height), Number(size.thickness ?? 0), size.mark ? sizeMarks.indexOf(size.mark) + 1 : 0]
  const [left, right] = [key(a), key(b)]
  const different = left.findIndex((value, index) => value !== right[index])
  return different === -1 ? 0 : left[different]! - right[different]!
}
