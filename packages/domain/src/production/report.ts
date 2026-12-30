import { Decimal } from 'decimal.js'
import type { Movement, StockCount } from './balance.ts'
import { type DayAmounts, type OutReason, outReasons } from './day-entry.ts'
import { ProductionError } from './errors.ts'
import { partOf, type ProductLine, productLines, type ProductState } from './product.ts'
import { sizeCode, type SizeMark } from './size.ts'

export function checkPeriod(from: string, to: string, today: string): void {
  if (from > today || to > today) throw new ProductionError('DATE_IN_FUTURE')
}

export interface StockDay {
  date: string
  in: string
  out: string
  /** Остаток по расчёту, без пересчёта этого дня. */
  expected: string
  count: string | null
  difference: string | null
  closing: string
}

/** Насколько пересчёт отличается от расчёта. */
export const countDifference = (expected: string, qty: string): string => new Decimal(qty).minus(expected).toFixed()

/** Остаток по дням, в которые что-то произошло. Формула та же, что у balanceAt. */
export function stockDays(opening: string, movements: readonly Movement[], counts: readonly StockCount[]): StockDay[] {
  const dates = [...new Set([...movements, ...counts].map((item) => item.date))].sort()
  const moved = new Map(movements.map((item) => [item.date, item]))
  const counted = new Map(counts.map((item) => [item.date, item.qty]))
  let balance = new Decimal(opening)
  return dates.map((date) => {
    const { in: income, out } = moved.get(date) ?? { in: '0', out: '0' }
    const expected = balance.plus(income).minus(out)
    const count = counted.get(date) ?? null
    balance = count === null ? expected : new Decimal(count)
    return { date, in: income, out, expected: expected.toFixed(), count, difference: count === null ? null : countDifference(expected.toFixed(), count), closing: balance.toFixed() }
  })
}

export interface ItemPeriod {
  product: Pick<ProductState, 'id' | 'kind' | 'line' | 'unit' | 'kgPerPack' | 'isPpPack' | 'size'>
  in: string
  returned: string
  out: string
  outOther: Record<OutReason, string>
  /** Остаток на конец периода. */
  closing: string
}

export const totalKeys = ['production', 'usage', 'purchase', 'sales', 'waste_shipped', 'returned', 'out_other'] as const
export type TotalKey = (typeof totalKeys)[number]
export interface TotalTable { items: { productId: string; qty: string; kg: string }[]; /** Упаковки переведены в кг. */ kg: string }
export interface Processing { line: ProductLine; taken: string; produced: string; loss: string; /** Пусто, если заготовок не брали. */ percent: string | null }
export interface RollFlow { produced: string; /** На клеевую машину. */ used: string; outOther: string; closing: string }
/** Рулоны по кодам в кг, сырьё и отходы PP в единице позиции (PRD-15). */
export interface RollTotals extends RollFlow { codes: (RollFlow & { code: string })[]; items: { productId: string; in: string; out: string; closing: string }[] }
export interface PeriodTotals {
  tables: Record<TotalKey, TotalTable>
  reasons: { reason: OutReason; kg: string }[]
  processing: Processing[]
  /** Размеры L и PP — longsong. Их расход остаётся внутри фабрики: L идёт в PP PACK. */
  lem: { produced: string; sold: string; toPpPack: string; longsongPp: string; outOther: string; closing: string }
  roll: RollTotals
  sizeCodes: { code: string; closing: string }[]
  /** Все коды справочника, в том числе с нулевой суммой. */
  allSizeCodes: { code: string; closing: string }[]
}

const sum = (values: readonly Decimal.Value[]) => values.reduce<Decimal>((total, value) => total.plus(value), new Decimal(0))

/** Доля в процентах, один знак. Пусто, если делить не на что. */
export const shareOf = (part: string, total: string): string | null =>
  (new Decimal(total).isZero() ? null : new Decimal(part).div(total).times(100).toDecimalPlaces(1).toFixed())

export function sumEntries(entries: readonly Omit<DayAmounts, 'inIsAuto'>[]): Pick<ItemPeriod, 'in' | 'returned' | 'out' | 'outOther'> {
  const total = (values: readonly string[]) => sum(values).toFixed()
  const other = (reason: OutReason) => total(entries.filter((entry) => entry.outReason === reason).map((entry) => entry.outOther))
  return {
    in: total(entries.map((entry) => entry.in)), returned: total(entries.map((entry) => entry.returned)), out: total(entries.map((entry) => entry.out)),
    outOther: Object.fromEntries(outReasons.map((reason) => [reason, other(reason)])) as Record<OutReason, string>,
  }
}

/** Итоги периода по таблице PRD-6. */
export function periodTotals(items: readonly ItemPeriod[]): PeriodTotals {
  const rows = items.map((item) => {
    const outOther = sum(Object.values(item.outOther))
    return { ...item, outOther, reasons: item.outOther, made: new Decimal(item.in).minus(item.returned), used: new Decimal(item.out).minus(outOther) }
  })
  type Row = (typeof rows)[number]
  const toKg = ({ product }: Row, qty: Decimal.Value) => new Decimal(qty).times(product.kgPerPack ?? 1)

  const table = (fits: (product: Row['product']) => boolean, value: (row: Row) => Decimal): TotalTable => {
    const found = rows.filter((row) => fits(row.product) && !value(row).isZero())
    return {
      items: found.map((row) => ({ productId: row.product.id, qty: value(row).toFixed(), kg: toKg(row, value(row)).toFixed() })),
      kg: sum(found.map((row) => toKg(row, value(row)))).toFixed(),
    }
  }
  // Сырьё и отходы рулонов стоят отдельно: иначе эти таблицы перестали бы совпадать с Jenis Barang.
  const jenis = (fits: (product: Row['product']) => boolean) => (product: Row['product']) => partOf(product) === 'jenis' && fits(product)
  const tables: PeriodTotals['tables'] = {
    production: table(jenis(({ kind, isPpPack }) => kind === 'semi' || kind === 'finished' || kind === 'waste' || isPpPack), (row) => row.made),
    usage: table(jenis(({ kind }) => kind === 'raw' || kind === 'semi'), (row) => row.used),
    purchase: table(jenis(({ kind, isPpPack }) => kind === 'raw' && !isPpPack), (row) => row.made),
    sales: table(({ kind }) => kind === 'finished', (row) => row.used),
    waste_shipped: table(jenis(({ kind }) => kind === 'waste'), (row) => row.used),
    returned: table(() => true, (row) => new Decimal(row.returned)),
    out_other: table(() => true, (row) => row.outOther),
  }

  const reasons = outReasons.map((reason) => ({ reason, kg: sum(rows.map((row) => toKg(row, row.reasons[reason]))) }))
    .filter(({ kg }) => !kg.isZero()).map(({ reason, kg }) => ({ reason, kg: kg.toFixed() }))

  const processing = productLines.filter((line) => line !== 'pp').flatMap((line): Processing[] => {
    const of = (kind: 'semi' | 'finished') => rows.filter(({ product }) => product.line === line && product.kind === kind)
    const taken = sum(of('semi').map((row) => toKg(row, row.used)))
    const produced = sum(of('finished').map((row) => toKg(row, row.made)))
    if (taken.isZero() && produced.isZero()) return []
    const loss = taken.minus(produced)
    return [{ line, taken: taken.toFixed(), produced: produced.toFixed(), loss: loss.toFixed(), percent: taken.isZero() ? null : loss.div(taken).times(100).toDecimalPlaces(1).toFixed() }]
  })

  const lem = rows.filter(({ product }) => product.kind === 'lem')
  const used = (mark: SizeMark | null) => sum(lem.filter(({ product }) => product.size!.mark === mark).map((row) => row.used)).toFixed()
  const codes = new Map<string, { width: number; closing: Decimal }>()
  for (const { product, closing } of lem) {
    const code = sizeCode(product.size!)
    codes.set(code, { width: Number(product.size!.width), closing: (codes.get(code)?.closing ?? new Decimal(0)).plus(closing) })
  }
  const allSizeCodes = [...codes].sort(([a, left], [b, right]) => left.width - right.width || a.localeCompare(b)).map(([code, { closing }]) => ({ code, closing: closing.toFixed() }))

  const flow = (list: readonly Row[]): RollFlow => ({
    produced: sum(list.map((row) => row.made)).toFixed(), used: sum(list.map((row) => row.used)).toFixed(),
    outOther: sum(list.map((row) => row.outOther)).toFixed(), closing: sum(list.map((row) => row.closing)).toFixed(),
  })
  const isEmpty = (values: readonly string[]) => values.every((value) => new Decimal(value).isZero())
  const rolls = rows.filter(({ product }) => product.kind === 'roll')
  const rollCodes = [...new Set(rolls.map(({ product }) => sizeCode(product.size!)))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)))
    .map((code) => ({ code, ...flow(rolls.filter(({ product }) => sizeCode(product.size!) === code)) }))
    .filter(({ code: _, ...values }) => !isEmpty(Object.values(values)))
  const rollItems = rows.filter(({ product }) => product.line === 'pp').map((row) => ({ productId: row.product.id, in: row.in, out: row.out, closing: row.closing }))
    .filter((item) => !isEmpty([item.in, item.out, item.closing]))
  return {
    tables, reasons, processing, allSizeCodes, roll: { ...flow(rolls), codes: rollCodes, items: rollItems },
    lem: {
      produced: sum(lem.map((row) => row.made)).toFixed(), sold: used(null), toPpPack: used('L'), longsongPp: used('PP'),
      outOther: sum(lem.map((row) => row.outOther)).toFixed(), closing: sum(lem.map((row) => row.closing)).toFixed(),
    },
    sizeCodes: allSizeCodes.filter(({ closing }) => closing !== '0'),
  }
}
