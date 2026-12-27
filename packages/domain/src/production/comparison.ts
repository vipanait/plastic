import { Decimal } from 'decimal.js'
import type { ItemPeriod } from './report.ts'
import { type ChartPart, type FlowGroup, flowGroup, periodDetails, periodLoss } from './report-charts.ts'
import { addDays } from './work-date.ts'

/** previous — период прямо перед выбранным, year — те же даты год назад. */
export const comparisons = ['previous', 'year'] as const
export type Comparison = (typeof comparisons)[number]
/** month — календарный месяц с первого числа, days — любой другой период. */
export const comparedKinds = ['month', 'days'] as const
export type ComparedKind = (typeof comparedKinds)[number]
export const noComparisons = ['too_early', 'overlap'] as const
/** Почему сравнить нельзя: даты раньше поддерживаемых или база пересекается с выбранным периодом. */
export type NoComparison = (typeof noComparisons)[number]

const FIRST_DATE = '2000-01-01'
const lastOfMonth = (month: string) => addDays(`${addDays(`${month}-28`, 7).slice(0, 7)}-01`, -1)
const yearAgo = (date: string) => {
  const year = String(Number(date.slice(0, 4)) - 1)
  return date.endsWith('-02-29') ? `${year}-02-28` : `${year}${date.slice(4)}`
}

/** С каким периодом сравнивать. Длины могут различаться, суммы под длину не подгоняются. */
export function comparisonPeriod({ kind, from, to }: { kind: ComparedKind; from: string; to: string }, by: Comparison): ChartPart | NoComparison {
  const base = basePeriod(kind, from, to, by)
  return base.from < FIRST_DATE ? 'too_early' : base.to >= from ? 'overlap' : base
}

function basePeriod(kind: ComparedKind, from: string, to: string, by: Comparison): ChartPart {
  if (kind === 'month') {
    const month = (by === 'year' ? yearAgo(from) : addDays(from, -1)).slice(0, 7)
    const last = lastOfMonth(month)
    const same = `${month}-${to.slice(8)}`
    return { from: `${month}-01`, to: to === lastOfMonth(to.slice(0, 7)) || same > last ? last : same }
  }
  if (by === 'year') return { from: yearAgo(from), to: yearAgo(to) }
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000
  return { from: addDays(from, -1 - days), to: addDays(from, -1) }
}

/** difference = выбранный период − база. percent пуст, если база не больше нуля. */
export interface Change { base: string; difference: string; percent: string | null }
/** null — данных за базу нет, и это не ноль. since — записи начались внутри базы, она неполная. */
export interface GroupChanges { produced: Change | null; sold: Change | null; /** Без процента. */ closing: Change | null; since: string | null }
export interface PeriodChanges {
  finished: GroupChanges
  lem: GroupChanges
  /** Проценты потерь: difference — в процентных пунктах. Пусто, если в одном из периодов не брали заготовок. */
  loss: { base: string; difference: string } | null
}

/** С какого дня известны движение и остаток. Пусто — записей нет. */
export interface History { flowsFrom: string | null; closingFrom: string | null }
export interface FirstDates { product: Pick<ItemPeriod['product'], 'kind' | 'size'>; firstEntry: string | null; firstCount: string | null }

const earliest = (dates: readonly (string | null)[]) => dates.reduce((first, date) => (first === null || (date !== null && date < first) ? date : first), null)

/** Начальный остаток — это остаток на конец дня, поэтому движение известно со следующего. */
export function historyOf(items: readonly FirstDates[]): Record<FlowGroup, History> {
  const group = (name: FlowGroup): History => {
    const rows = items.filter(({ product }) => flowGroup(product) === name)
    return {
      flowsFrom: earliest(rows.flatMap(({ firstEntry, firstCount }) => [firstEntry, firstCount && addDays(firstCount, 1)])),
      closingFrom: earliest(rows.flatMap(({ firstEntry, firstCount }) => [firstEntry, firstCount])),
    }
  }
  return { finished: group('finished'), lem: group('lem') }
}

const percents = (value: Decimal) => value.toDecimalPlaces(1).toFixed()

/** Сравнивает главные числа двух периодов по точным значениям. Округляется только ответ. */
export function comparePeriods(current: readonly ItemPeriod[], base: readonly ItemPeriod[], period: ChartPart, history: Record<FlowGroup, History>): PeriodChanges {
  const group = (name: FlowGroup): GroupChanges => {
    const { flowsFrom, closingFrom } = history[name]
    const change = (metric: 'produced' | 'sold' | 'closing', since: string | null): Change | null => {
      if (since === null || since > period.to) return null
      const before = new Decimal(periodDetails(base, metric, name).kg)
      const difference = new Decimal(periodDetails(current, metric, name).kg).minus(before)
      return { base: before.toFixed(), difference: difference.toFixed(), percent: metric !== 'closing' && before.gt(0) ? percents(difference.div(before).times(100)) : null }
    }
    return {
      produced: change('produced', flowsFrom), sold: change('sold', flowsFrom), closing: change('closing', closingFrom),
      since: flowsFrom !== null && flowsFrom > period.from && flowsFrom <= period.to ? flowsFrom : null,
    }
  }
  const [now, before] = [periodLoss(current).percent, periodLoss(base).percent]
  return { finished: group('finished'), lem: group('lem'), loss: now && before ? { base: percents(before), difference: percents(now.minus(before)) } : null }
}
