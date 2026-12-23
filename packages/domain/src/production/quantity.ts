import { Decimal } from 'decimal.js'
import { ProductionError } from './errors.ts'

const MAX = new Decimal('9999999999.99')

// Одинаковые разделители через каждые три цифры — тысячи, как принято в Индонезии: 1.500 — полторы тысячи (PRD-7).
const thousands = /^([1-9]\d{0,2}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d{1,2}))?$/
const plain = /^(\d+)(?:[.,](\d{1,2}))?$/

/** Читает число, введённое человеком. Возвращает запись с точкой и без лишних нулей. */
export function parseQuantity(raw: string): string {
  const text = raw.trim()
  const grouped = thousands.exec(text)
  const [whole, fraction] = grouped ? [grouped[1]!.replace(/[.,]/g, ''), grouped[3]] : (plain.exec(text)?.slice(1) ?? [])
  if (whole === undefined) throw new ProductionError('INVALID_QUANTITY')
  const value = new Decimal(`${whole}.${fraction ?? '0'}`)
  if (value.gt(MAX)) throw new ProductionError('INVALID_QUANTITY')
  return value.toFixed()
}

/** Читает количество из запроса к API: точка перед дробной частью, без разделителя тысяч. */
export function toQuantity(raw: string): string {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(raw)) throw new ProductionError('INVALID_QUANTITY')
  return new Decimal(raw).toFixed()
}
