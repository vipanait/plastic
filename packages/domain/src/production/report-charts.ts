import { Decimal } from 'decimal.js'
import type { DayAmounts } from './day-entry.ts'
import type { ProductLine } from './product.ts'
import { type ItemPeriod, periodTotals, sumEntries } from './report.ts'
import { addDays } from './work-date.ts'

type Entry = Omit<DayAmounts, 'inIsAuto'> & { date: string }
export interface ChartItem { product: ItemPeriod['product']; entries: readonly Entry[]; /** Остаток на конец периода. */ closing: string }

export type ChartStep = 'day' | 'week' | 'month'
export interface ChartPart { from: string; to: string }

const WEEK = 7
const MAX_DAILY = 14
const MAX_WEEKLY = 92

/** Делит период на отрезки графика: дни, семидневки от начала периода или календарные месяцы. Последний отрезок может быть короче. */
export function chartParts(from: string, to: string): { step: ChartStep; parts: ChartPart[] } {
  const step = addDays(from, MAX_DAILY) > to ? 'day' : addDays(from, MAX_WEEKLY) > to ? 'week' : 'month'
  const next = (date: string) => (step === 'month' ? `${addDays(`${date.slice(0, 7)}-28`, WEEK).slice(0, 7)}-01` : addDays(date, step === 'week' ? WEEK : 1))
  const parts: ChartPart[] = []
  for (let date = from; date <= to; date = next(date)) {
    const last = addDays(next(date), -1)
    parts.push({ from: date, to: last > to ? to : last })
  }
  return { step, parts }
}

/** Произведено и продано, кг. */
export interface Flow { produced: string; sold: string }
export interface PeriodCharts {
  step: ChartStep
  parts: (ChartPart & { finished: Flow; lem: Flow; /** Только линии, по которым была переработка. */ losses: { line: ProductLine; percent: string | null }[] })[]
  summary: { finished: Flow & { closing: string }; lem: Flow & { closing: string }; /** Потери по линиям, где брали заготовки. percent пуст, если таких нет. */ loss: { kg: string; percent: string | null } }
}

const sum = (values: readonly Decimal.Value[]) => values.reduce<Decimal>((total, value) => total.plus(value), new Decimal(0))

/** Готовая продукция и размеры на продажу считаются отдельно. Размеры L и PP сюда не входят: они остаются внутри фабрики. */
function flows(items: readonly ItemPeriod[]) {
  const group = (fits: (product: ItemPeriod['product']) => boolean) => {
    const rows = items.filter(({ product }) => fits(product))
    const total = (value: (row: ItemPeriod) => Decimal.Value) => sum(rows.map((row) => new Decimal(value(row)).times(row.product.kgPerPack ?? 1))).toFixed()
    return {
      produced: total((row) => new Decimal(row.in).minus(row.returned)), sold: total((row) => new Decimal(row.out).minus(sum(Object.values(row.outOther)))),
      closing: total((row) => row.closing),
    }
  }
  return { finished: group(({ kind }) => kind === 'finished'), lem: group(({ kind, size }) => kind === 'lem' && size?.mark === null) }
}

/** Главные числа периода и ряды для графиков. Формулы те же, что в итогах (PRD-6). */
export function periodCharts(items: readonly ChartItem[], from: string, to: string): PeriodCharts {
  const within = (part: ChartPart): ItemPeriod[] =>
    items.map(({ product, entries, closing }) => ({ product, closing, ...sumEntries(entries.filter(({ date }) => date >= part.from && date <= part.to)) }))
  const { step, parts } = chartParts(from, to)
  const whole = within({ from, to })
  // Линия, где готовое записали, а заготовок не брали, скрыла бы потери остальных.
  const processing = periodTotals(whole).processing.filter((row) => row.percent !== null)
  const taken = sum(processing.map((row) => row.taken))
  const loss = sum(processing.map((row) => row.loss))
  return {
    step,
    parts: parts.map((part) => {
      const rows = within(part)
      const { finished, lem } = flows(rows)
      return {
        ...part, finished: { produced: finished.produced, sold: finished.sold }, lem: { produced: lem.produced, sold: lem.sold },
        losses: periodTotals(rows).processing.map(({ line, percent }) => ({ line, percent })),
      }
    }),
    summary: { ...flows(whole), loss: { kg: loss.toFixed(), percent: taken.isZero() ? null : loss.div(taken).times(100).toDecimalPlaces(1).toFixed() } },
  }
}

/** За сколько последних дней считается средний расход сырья. */
export const COVER_DAYS = 30

/** На сколько полных дней хватит остатка при среднем расходе за COVER_DAYS дней. Пусто, если сырьё не расходовали. */
export function daysOfStock(closing: string, entries: readonly Pick<DayAmounts, 'out' | 'outOther'>[]): number | null {
  const used = sum(entries.map(({ out, outOther }) => new Decimal(out).minus(outOther)))
  return used.isZero() ? null : new Decimal(closing).times(COVER_DAYS).div(used).floor().toNumber()
}
