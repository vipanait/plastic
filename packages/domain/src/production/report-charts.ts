import { Decimal } from 'decimal.js'
import type { DayAmounts } from './day-entry.ts'
import type { ProductLine } from './product.ts'
import { type ItemPeriod, periodTotals, sumEntries, type TotalTable } from './report.ts'
import { addDays } from './work-date.ts'

type Entry = Omit<DayAmounts, 'inIsAuto'> & { date: string }
export interface ChartItem { product: ItemPeriod['product']; entries: readonly Entry[]; /** Остаток на конец периода. */ closing: string }

export type ChartStep = 'day' | 'week' | 'month'
export interface ChartPart { from: string; to: string }

const WEEK = 7
const MAX_DAILY = 31
const MAX_WEEKLY = 92

/** Делит период на отрезки графика: дни, семидневки от начала периода или календарные месяцы. Крайние отрезки могут быть короче. */
export function chartParts(from: string, to: string, chosen?: ChartStep): { step: ChartStep; parts: ChartPart[] } {
  const step = chosen ?? (addDays(from, MAX_DAILY) > to ? 'day' : addDays(from, MAX_WEEKLY) > to ? 'week' : 'month')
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
export interface PartNumbers extends ChartPart { finished: Flow; lem: Flow; /** Только линии, по которым была переработка. */ losses: { line: ProductLine; percent: string | null }[] }
export interface PeriodCharts {
  step: ChartStep
  parts: PartNumbers[]
  /** Те же ряды неделями: на телефоне месяц по дням мелкий. Пусто, если дни и так помещаются или график уже не по дням. */
  weekly: PartNumbers[] | null
  summary: { finished: Flow & { closing: string }; lem: Flow & { closing: string }; /** Потери по линиям, где брали заготовки. percent пуст, если таких нет. */ loss: { kg: string; percent: string | null } }
}

const sum = (values: readonly Decimal.Value[]) => values.reduce<Decimal>((total, value) => total.plus(value), new Decimal(0))

export type FlowGroup = 'finished' | 'lem'
export type FlowMetric = 'produced' | 'sold' | 'closing'
/** Готовая продукция и размеры на продажу считаются отдельно. Размеры L и PP сюда не входят: они остаются внутри фабрики. */
export const flowGroup = ({ kind, size }: Pick<ItemPeriod['product'], 'kind' | 'size'>): FlowGroup | null =>
  (kind === 'finished' ? 'finished' : kind === 'lem' && size?.mark === null ? 'lem' : null)
const flowValue: Record<FlowMetric, (row: ItemPeriod) => Decimal> = {
  produced: (row) => new Decimal(row.in).minus(row.returned),
  sold: (row) => new Decimal(row.out).minus(sum(Object.values(row.outOther))),
  closing: (row) => new Decimal(row.closing),
}

/** Из каких позиций сложилось главное число. */
export function periodDetails(items: readonly ItemPeriod[], metric: FlowMetric, group: FlowGroup): TotalTable {
  const rows = items.filter(({ product }) => flowGroup(product) === group).map((row) => ({ row, qty: flowValue[metric](row) })).filter(({ qty }) => !qty.isZero())
    .map(({ row, qty }) => ({ productId: row.product.id, qty: qty.toFixed(), kg: qty.times(row.product.kgPerPack ?? 1).toFixed() }))
  return { items: rows, kg: sum(rows.map(({ kg }) => kg)).toFixed() }
}

function flows(items: readonly ItemPeriod[]) {
  const group = (name: FlowGroup) => {
    const total = (metric: FlowMetric) => periodDetails(items, metric, name).kg
    return { produced: total('produced'), sold: total('sold'), closing: total('closing') }
  }
  return { finished: group('finished'), lem: group('lem') }
}

/** Потери всех линий без округления. percent пуст, если заготовок не брали. */
export function periodLoss(items: readonly ItemPeriod[]): { kg: Decimal; percent: Decimal | null } {
  // Линия, где готовое записали, а заготовок не брали, скрыла бы потери остальных.
  const processing = periodTotals(items).processing.filter((row) => row.percent !== null)
  const taken = sum(processing.map((row) => row.taken))
  const kg = sum(processing.map((row) => row.loss))
  return { kg, percent: taken.isZero() ? null : kg.div(taken).times(100) }
}

/** Главные числа периода и ряды для графиков. Формулы те же, что в итогах (PRD-6). */
export function periodCharts(items: readonly ChartItem[], from: string, to: string): PeriodCharts {
  const within = (part: ChartPart): ItemPeriod[] =>
    items.map(({ product, entries, closing }) => ({ product, closing, ...sumEntries(entries.filter(({ date }) => date >= part.from && date <= part.to)) }))
  const { step, parts } = chartParts(from, to)
  const whole = within({ from, to })
  const loss = periodLoss(whole)
  const numbers = (list: readonly ChartPart[]) => list.map((part): PartNumbers => {
    const rows = within(part)
    const { finished, lem } = flows(rows)
    return {
      ...part, finished: { produced: finished.produced, sold: finished.sold }, lem: { produced: lem.produced, sold: lem.sold },
      losses: periodTotals(rows).processing.map(({ line, percent }) => ({ line, percent })),
    }
  })
  return {
    step, parts: numbers(parts), weekly: step === 'day' && parts.length > WEEK ? numbers(chartParts(from, to, 'week').parts) : null,
    summary: { ...flows(whole), loss: { kg: loss.kg.toFixed(), percent: loss.percent?.toDecimalPlaces(1).toFixed() ?? null } },
  }
}

/** За сколько последних дней считается средний расход сырья. */
export const COVER_DAYS = 30

/** Расход в производство: без возвратов на переплавку и других причин. */
export const usedInProduction = (entries: readonly Pick<DayAmounts, 'out' | 'outOther'>[]): Decimal => sum(entries.map(({ out, outOther }) => new Decimal(out).minus(outOther)))

/** На сколько дней хватит остатка при среднем расходе за COVER_DAYS дней, без округления. Пусто, если позицию не расходовали. */
export function stockCover(closing: string, entries: readonly Pick<DayAmounts, 'out' | 'outOther'>[]): Decimal | null {
  const used = usedInProduction(entries)
  return used.isZero() ? null : new Decimal(closing).times(COVER_DAYS).div(used)
}
/** Полные дни. */
export const fullDays = (cover: Decimal): number => cover.floor().toNumber()
