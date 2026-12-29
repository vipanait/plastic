import { Decimal } from 'decimal.js'
import type { DayAmounts } from './day-entry.ts'
import type { ProductKind } from './product.ts'

/** Что обычно вносят по позиции: по последним 60 записям до этого дня. */
export interface Usual {
  /** Наибольшее из последних 60 ненулевых чисел колонки и сколько таких чисел нашлось. */
  inMax: string
  inCount: number
  outMax: string
  outCount: number
  /** Из скольких последних записей колонка была заполнена. */
  entries: number
  inFilled: number
  outFilled: number
}

export type Column = 'in' | 'out'
export interface Warning { code: 'UNUSUALLY_LARGE' | 'UNUSUAL_COLUMN'; column: Column }

const ENOUGH_FOR_MAX = 5
const ENOUGH_FOR_COLUMN = 20
const RARE = 0.05
/** Больше этого без истории записей — вопрос. */
const firstLimits: Partial<Record<ProductKind, number>> = { lem: 325, roll: 650 }

/** Похоже на опечатку: человек подтверждает число или исправляет (PRD-7). Проверяются только изменённые колонки. */
export function findWarnings(kind: ProductKind, amounts: DayAmounts, before: DayAmounts, usual: Usual): Warning[] {
  return (['in', 'out'] as const).flatMap((column) => {
    const value = new Decimal(amounts[column])
    if (value.isZero() || value.eq(before[column]) || (column === 'in' && amounts.inIsAuto)) return []
    const [max, count, filled] =
      column === 'in' ? [usual.inMax, usual.inCount, usual.inFilled] : [usual.outMax, usual.outCount, usual.outFilled]
    const limit = count >= ENOUGH_FOR_MAX ? new Decimal(max).times(2) : new Decimal(firstLimits[kind] ?? 5000)
    const found: Warning[] = []
    if (value.gt(limit)) found.push({ code: 'UNUSUALLY_LARGE', column })
    if (usual.entries >= ENOUGH_FOR_COLUMN && filled <= usual.entries * RARE) found.push({ code: 'UNUSUAL_COLUMN', column })
    return found
  })
}
