import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'

export const sizeMarks = ['L', 'PP'] as const
export type SizeMark = (typeof sizeMarks)[number]

/** Размер Mesin Lem или рулона PP. Все части определяются из названия. */
export interface Size {
  name: string
  width: string
  /** Пусто у рулона: у него только ширина и толщина. */
  height: string | null
  /** Пусто, если толщина в названии не указана. */
  thickness: string | null
  mark: SizeMark | null
}

const pattern = /^(\d{1,4}(?:\.\d{1,2})?)X(\d{1,4}(?:\.\d{1,2})?)(?:X(0\.\d{1,2}))?\s*(L|PP)?$/

// Пробел внутри чисел — ошибка: иначе «10X20 0.8» молча стало бы размером 10X200.8.
const clean = (raw: string) => raw.trim().toUpperCase().replace(/[Х*×]/g, 'X').replace(/,/g, '.').replace(/\s*X\s*/g, 'X')

export function parseSize(raw: string): Size {
  const parts = pattern.exec(clean(raw))
  if (!parts) throw new ProductionError('INVALID_SIZE', 'name')
  const [width, height, thickness] = [parts[1], parts[2], parts[3]].map((part) => (part === undefined ? null : new Decimal(part)))
  // Высота меньше сантиметра — это толщина: «10X0.3» — рулон, а не размер Mesin Lem.
  if (width!.isZero() || height!.lt(1) || thickness?.isZero()) throw new ProductionError('INVALID_SIZE', 'name')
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

const rollPattern = /^(\d{1,4}(?:\.\d{1,2})?)X(0\.\d{1,2})$/

/** Рулон PP: ширина и толщина, например «10X0.3». «0.1» и «0.10» — одна толщина (PRD-15). */
export function parseRoll(raw: string): Size {
  const parts = rollPattern.exec(clean(raw))
  if (!parts) throw new ProductionError('INVALID_SIZE', 'name')
  const [width, thickness] = [new Decimal(parts[1]!), new Decimal(parts[2]!)]
  if (width.isZero() || thickness.isZero()) throw new ProductionError('INVALID_SIZE', 'name')
  return { name: `${width.toFixed()}X0.${rollDigits(thickness.toFixed())}`, width: width.toFixed(), height: null, thickness: thickness.toFixed(), mark: null }
}
/** Цифры толщины, как их пишет фабрика: 0.3 → 3, 0.1 → 10, 0.14 → 14. */
const rollDigits = (thickness: string): string => (thickness === '0.1' ? '10' : thickness.replace('0.', ''))

/** Код из итогов Excel. Mesin Lem: ширина и цифры толщины, без толщины считается 0.3 (PRD-6). Рулон: R и цифры толщины (PRD-15). */
export const sizeCode = ({ width, height, thickness }: Pick<Size, 'width' | 'height' | 'thickness'>): string =>
  (height === null ? `R${rollDigits(thickness!)}` : width + (thickness ?? '0.3').replace('0.', ''))

/** Рулоны стоят по толщине, внутри неё по ширине (PRD-15), размеры Mesin Lem — по ширине и длине. */
export function compareSizes(a: Size, b: Size): number {
  const key = ({ width, height, thickness, mark }: Size) =>
    (height === null ? [Number(rollDigits(thickness!)), Number(width)] : [Number(width), Number(height), Number(thickness ?? 0), mark ? sizeMarks.indexOf(mark) + 1 : 0])
  const [left, right] = [key(a), key(b)]
  const different = left.findIndex((value, index) => value !== right[index])
  return different === -1 ? 0 : left[different]! - right[different]!
}
