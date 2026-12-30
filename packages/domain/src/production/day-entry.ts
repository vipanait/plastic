import { Decimal } from 'decimal.js'
import { type DayStage, dayStages, isClosed, type StageProgress, stageStatus } from './day-stage.ts'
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

/**
 * Сколько рулона ушло на печать. Это часть общего расхода, поэтому неважно, кто внёс число первым: этап Roll PP или Sablon (PRD-16).
 * Расход растёт, если печать больше него. Если весь расход и был печатью, он меняется вместе с ней: иначе опечатка в печати
 * осталась бы лишним расходом. keepTotal — общий расход сейчас вносит сам этап Roll PP, и уменьшать его нельзя.
 */
export function withPrinting(amounts: DayAmounts, qty: string, keepTotal: boolean): DayAmounts {
  const printed = amounts.outReason === 'sablon' ? amounts.outOther : '0'
  const out = !keepTotal && new Decimal(amounts.out).eq(printed) ? new Decimal(qty) : Decimal.max(amounts.out, qty)
  return { ...amounts, out: out.toFixed(), outOther: qty, outReason: new Decimal(qty).isZero() ? null : 'sablon' }
}

/** Приход PP PACK за день. */
export const sumOfSizesL = (entries: readonly { mark: SizeMark | null; in: string }[]): string =>
  entries.filter((entry) => entry.mark === 'L').reduce((sum, entry) => sum.plus(entry.in), new Decimal(0)).toFixed()

/** Расход краски и растворителя на печать за день. Остаток фабрика не ведёт, поэтому это не позиции склада (PRD-16). */
export interface Inks { inkKg: string; thinnerL: string }
export const noInks: Inks = { inkKg: '0', thinnerL: '0' }
export const checkInks = ({ inkKg, thinnerL }: Inks): Inks => ({ inkKg: toQuantity(inkKg), thinnerL: toQuantity(thinnerL) })
export const sameInks = (a: Inks, b: Inks): boolean => new Decimal(a.inkKg).eq(b.inkKg) && new Decimal(a.thinnerL).eq(b.thinnerL)
/** Сколько из двух чисел внесено. */
export const filledInks = ({ inkKg, thinnerL }: Inks): number => [inkKg, thinnerL].filter((qty) => !new Decimal(qty).isZero()).length

export type DayStatus = 'full' | 'partial' | 'empty'

/** Сколько позиций внесено в каждой таблице фабрики. */
export type DayFilled = Record<ProductPart, number>
export const emptyFilled: DayFilled = { lem: 0, jenis: 0, roll: 0 }

/** Каких таблиц нет за день. Roll PP нужна только с первого дня, когда её начали вести (PRD-15). */
export const missingParts = (date: string, filled: DayFilled, firstRoll: string | null): ProductPart[] =>
  productParts.filter((part) => filled[part] === 0 && (part !== 'roll' || (firstRoll !== null && date >= firstRoll)))

export interface DayProgress {
  filled: DayFilled
  stages: Record<DayStage, StageProgress>
  /** Есть числа из Excel: там этапы не отмечали. */
  imported: boolean
}
export const emptyProgress: DayProgress = {
  filled: emptyFilled, imported: true,
  stages: { roll: { filled: 0, mark: null }, sablon: { filled: 0, mark: null }, lem: { filled: 0, mark: null }, raw: { filled: 0, mark: null }, goods: { filled: 0, mark: null } },
}

const isMarked = ({ stages }: DayProgress): boolean => dayStages.some((stage) => stages[stage].mark !== null)
/** Краски нет ни в одной таблице фабрики, она видна только в своём этапе. */
const hasEntries = ({ filled, stages }: DayProgress): boolean => productParts.some((part) => filled[part] > 0) || stages.sablon.filled > 0
/** По этапам оцениваем день с отметками или внесённый на сайте, перенесённый и пустой — по таблицам (PRD-16). */
const isStaged = (day: DayProgress): boolean => isMarked(day) || (!day.imported && hasEntries(day))

/** Чего не хватает дню: таблиц фабрики у перенесённого, этапов у остальных. */
export function dayGaps(date: string, day: DayProgress, firstRoll: string | null): { missing: ProductPart[]; stages: DayStage[] } {
  if (!isStaged(day)) return { missing: missingParts(date, day.filled, firstRoll), stages: [] }
  return { missing: [], stages: dayStages.filter((stage) => !isClosed(stageStatus(day.stages[stage]))) }
}

export function dayStatus(date: string, day: DayProgress, firstRoll: string | null): DayStatus {
  if (!hasEntries(day) && !isMarked(day)) return 'empty'
  const { missing, stages } = dayGaps(date, day, firstRoll)
  return missing.length + stages.length > 0 ? 'partial' : 'full'
}
