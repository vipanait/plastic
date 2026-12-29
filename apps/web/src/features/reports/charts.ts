import type { Locale, ReportCharts } from '@plastic/contracts'
import { addDays } from '@plastic/domain'
import type { RouteLocationRaw } from 'vue-router'
import { formatPeriod } from '../../shared/dates.ts'
import { datesBetween } from './periods.ts'

export interface ChartSeries { label: string; color: string; values: (number | null)[] }
export interface ChartData {
  /** Подписи оси. Неполный отрезок отмечен звёздочкой. */
  labels: string[]
  /** Точные даты для подсказки и таблицы. */
  titles: string[]
  /** Есть неполные недели или месяцы. */
  partial: boolean
  series: ChartSeries[]
}

export interface ChartView {
  data: ChartData
  kind: 'line' | 'bar'
  unit: string
  /** Заголовок первой колонки в таблице. */
  axis: string
  /** Куда ведёт каждый отрезок. */
  links: { text: string; to: RouteLocationRaw }[]
}
/** Ряды по дням, неделям или месяцам. */
export type ChartRows = Pick<ReportCharts, 'step' | 'parts'>
type Translate = (key: string, named?: Record<string, unknown>, plural?: number) => string

// Цвета различимы при дальтонизме и на белом фоне. Цвет закреплён за линией, а не за её местом.
export const chartColors = { first: '#00897B', second: '#D9730D', third: '#5B5BD6' } as const
const lineColors = { flexible: chartColors.first, warna: chartColors.second, pop_ice: chartColors.third } as const
/** Линия pp в переработке не участвует (PRD-15). */
const lossLines = ['flexible', 'warna', 'pop_ice'] as const

/** Подпись отрезка: «24 Des», «1–7 Des» или «Des 2026». */
export function partLabel({ from, to }: { from: string; to: string }, step: ReportCharts['step'], locale: Locale): string {
  const format = new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', step === 'month' ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return step === 'month' ? format.format(new Date(from)) : format.formatRange(new Date(from), new Date(to))
}

const isFirst = (date: string) => date.endsWith('-01')
/** Неделя короче семи дней или не весь календарный месяц. */
export const isPartial = ({ from, to }: { from: string; to: string }, step: ReportCharts['step']): boolean =>
  (step === 'week' ? addDays(from, 6) > to : step === 'month' && !(isFirst(from) && isFirst(addDays(to, 1))))

function axis({ step, parts }: ChartRows, locale: Locale, t: Translate): Omit<ChartData, 'series'> {
  const partial = parts.map((part) => isPartial(part, step))
  return {
    labels: parts.map((part, index) => `${partLabel(part, step, locale)}${partial[index] ? '*' : ''}`),
    titles: parts.map(({ from, to }, index) => {
      const days = datesBetween(from, to).length
      return step === 'day' ? formatPeriod(from, to, locale) : `${formatPeriod(from, to, locale)} (${t('charts.days', { n: days }, days)})${partial[index] ? '*' : ''}`
    }),
    partial: partial.includes(true),
  }
}
const empty: ChartData = { labels: [], titles: [], partial: false, series: [] }

/** Потери по линиям, %. Линий без переработки за весь период нет, дни без неё — разрыв. */
export function lossData(rows: ChartRows, locale: Locale, t: Translate): ChartData {
  const percent = (part: ChartRows['parts'][number], line: string) => part.losses.find((row) => row.line === line)?.percent ?? null
  return {
    ...axis(rows, locale, t),
    series: lossLines
      .map((line) => ({ label: t(`line.${line}`), color: lineColors[line], values: rows.parts.map((part) => { const value = percent(part, line); return value === null ? null : Number(value) }) }))
      .filter(({ values }) => values.some((value) => value !== null)),
  }
}

/** Дни без движения приходят нулями, поэтому одни нули значат, что данных нет. */
export function flowData(rows: ChartRows, group: 'finished' | 'lem', locale: Locale, t: Translate): ChartData {
  const series = [
    { label: t('total.production'), color: chartColors.first, values: rows.parts.map((part) => Number(part[group].produced)) },
    { label: t('total.sales'), color: chartColors.second, values: rows.parts.map((part) => Number(part[group].sold)) },
  ]
  return series.every(({ values }) => values.every((value) => value === 0)) ? empty : { ...axis(rows, locale, t), series }
}

/** Пустой график не рисуем: вместо него слова «нет данных». Ноль потерь — это ответ. */
export const isEmpty = ({ series }: ChartData): boolean => series.every(({ values }) => values.every((value) => value === null))
