import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'
import { toQuantity } from './quantity.ts'
import type { SizeMark } from './size.ts'

export const outReasons = ['longsong', 'remelt', 'defect', 'other'] as const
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

/** Есть ли записи в Mesin Lem и в Jenis Barang (PRD-9). */
export const dayStatus = ({ lem, jenis }: { lem: boolean; jenis: boolean }): DayStatus => (lem && jenis ? 'full' : lem || jenis ? 'partial' : 'empty')
