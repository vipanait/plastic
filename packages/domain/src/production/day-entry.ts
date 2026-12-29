import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'
import { type ProductPart, productParts } from './product.ts'
import { toQuantity } from './quantity.ts'
import type { SizeMark } from './size.ts'

/** sablon — рулон ушёл на печать, только у рулонов (PRD-15). */
export const outReasons = ['longsong', 'remelt', 'defect', 'sablon', 'other'] as const
export type OutReason = (typeof outReasons)[number]

/** Приход и расход одной позиции за день. Количества записаны так, как их передаёт API. */
export interface DayAmounts {
  in: string
  /** Часть прихода: вернул покупатель. */
  returned: string
  out: string
  /** Часть расхода: не продажа и не производство. */
  outOther: string
  outReason: OutReason | null
  /** Приход посчитала система: сумма размеров L (PRD-6). */
  inIsAuto: boolean
}

export const emptyAmounts: DayAmounts = { in: '0', returned: '0', out: '0', outOther: '0', outReason: null, inIsAuto: false }

export function checkAmounts(raw: DayAmounts): DayAmounts {
  const amounts = {
    ...raw, in: toQuantity(raw.in), returned: toQuantity(raw.returned), out: toQuantity(raw.out), outOther: toQuantity(raw.outOther),
  }
  const hasOther = !new Decimal(amounts.outOther).isZero()
  if (
    new Decimal(amounts.returned).gt(amounts.in) || new Decimal(amounts.outOther).gt(amounts.out) || hasOther !== (amounts.outReason !== null)
  ) throw new ProductionError('INVALID_PARTS')
  return amounts
}

export const sameAmounts = (a: DayAmounts, b: DayAmounts): boolean =>
  (['in', 'returned', 'out', 'outOther'] as const).every((key) => new Decimal(a[key]).eq(b[key])) &&
  a.outReason === b.outReason && a.inIsAuto === b.inIsAuto

/** Приход PP PACK за день. */
export const sumOfSizesL = (entries: readonly { mark: SizeMark | null; in: string }[]): string =>
  entries.filter((entry) => entry.mark === 'L').reduce((sum, entry) => sum.plus(entry.in), new Decimal(0)).toFixed()

export type DayStatus = 'full' | 'partial' | 'empty'

/** Сколько позиций внесено в каждой таблице фабрики. */
export type DayFilled = Record<ProductPart, number>
export const emptyFilled: DayFilled = { lem: 0, jenis: 0, roll: 0 }

/** Каких таблиц нет за день. Roll PP нужна только с первого дня, когда её начали вести (PRD-15). */
export const missingParts = (date: string, filled: DayFilled, firstRoll: string | null): ProductPart[] =>
  productParts.filter((part) => filled[part] === 0 && (part !== 'roll' || (firstRoll !== null && date >= firstRoll)))

export const dayStatus = (date: string, filled: DayFilled, firstRoll: string | null): DayStatus =>
  (productParts.every((part) => filled[part] === 0) ? 'empty' : missingParts(date, filled, firstRoll).length > 0 ? 'partial' : 'full')
