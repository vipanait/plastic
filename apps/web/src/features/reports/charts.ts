import type { Locale, ReportCharts, TotalsReport } from '@plastic/contracts'
import { productLines } from '@plastic/domain'

export interface ChartSeries { label: string; color: string; values: (number | null)[] }
export interface ChartData {
  labels: string[]
  /** Подписи на графике, если они подробнее, чем в таблице. */
  captions?: string[]
  series: ChartSeries[]
}

export interface ChartView {
  data: ChartData
  kind: 'line' | 'bar'
  /** Столбцы лежат, названия слева. */
  horizontal?: boolean
  unit: string
  /** Заголовок первой колонки в таблице. */
  axis: string
  /** Что именно посчитано. */
  hint?: string
  /** Конец оси. Значения больше видны в подписи, подсказке и таблице. */
  max?: number | undefined
}

// Цвета различимы при дальтонизме и на белом фоне. Цвет закреплён за линией, а не за её местом.
export const chartColors = { first: '#00897B', second: '#D9730D', third: '#5B5BD6' } as const
const lineColors = { flexible: chartColors.first, warna: chartColors.second, pop_ice: chartColors.third } as const

/** Подпись отрезка: «24 Des», «1–7 Des» или «Des 2026». */
export function partLabel({ from, to }: { from: string; to: string }, step: ReportCharts['step'], locale: Locale): string {
  const format = new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', step === 'month' ? { month: 'short', year: 'numeric', timeZone: 'UTC' } : { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return step === 'month' ? format.format(new Date(from)) : format.formatRange(new Date(from), new Date(to))
}

const labels = (charts: ReportCharts, locale: Locale) => charts.parts.map((part) => partLabel(part, charts.step, locale))

/** Потери по линиям, %. Линий без переработки за весь период нет, дни без неё — разрыв. */
export function lossData(charts: ReportCharts, locale: Locale, t: (key: string) => string): ChartData {
  const percent = (part: ReportCharts['parts'][number], line: string) => part.losses.find((row) => row.line === line)?.percent ?? null
  return {
    labels: labels(charts, locale),
    series: productLines
      .map((line) => ({ label: t(`line.${line}`), color: lineColors[line], values: charts.parts.map((part) => { const value = percent(part, line); return value === null ? null : Number(value) }) }))
      .filter(({ values }) => values.some((value) => value !== null)),
  }
}

/** Дни без движения приходят нулями, поэтому одни нули значат, что данных нет. */
export function flowData(charts: ReportCharts, group: 'finished' | 'lem', locale: Locale, t: (key: string) => string): ChartData {
  const series = [
    { label: t('total.production'), color: chartColors.first, values: charts.parts.map((part) => Number(part[group].produced)) },
    { label: t('total.sales'), color: chartColors.second, values: charts.parts.map((part) => Number(part[group].sold)) },
  ]
  return series.every(({ values }) => values.every((value) => value === 0)) ? { labels: [], series: [] } : { labels: labels(charts, locale), series }
}

const one = (rows: { label: string; value: string | number }[], label: string): ChartData =>
  ({ labels: rows.map((row) => row.label), series: [{ label, color: chartColors.first, values: rows.map((row) => Number(row.value)) }] })

/** Число дней стоит у названия: столбец длиннее оси обрывается. */
export const stockData = (charts: ReportCharts, label: string, caption: (name: string, days: number) => string): ChartData =>
  ({ ...one(charts.stock.map(({ name, days }) => ({ label: name, value: days })), label), captions: charts.stock.map(({ name, days }) => caption(name, days)) })

const TOP = 10
export function topSalesData({ tables, products }: TotalsReport, label: string): ChartData {
  const names = new Map(products.map((product) => [product.id, product.name]))
  const rows = [...tables.sales.items].sort((a, b) => Number(b.kg) - Number(a.kg)).slice(0, TOP)
  return one(rows.map((row) => ({ label: names.get(row.product_id)!, value: row.kg })), label)
}

export const sizeCodeData = ({ size_codes }: TotalsReport, label: string): ChartData => one(size_codes.map(({ code, closing }) => ({ label: code, value: closing })), label)

const LINE = 18
/** Длинное название в несколько строк: на телефоне Chart.js обрезал бы его начало. */
export function wrapLabel(label: string): string[] {
  const lines: string[] = []
  for (const word of label.split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && last.length + word.length < LINE) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

/** Пустой график не рисуем: вместо него слова «нет данных». Ноль — это ответ: сырья не хватит и на день. */
export const isEmpty = ({ series }: ChartData): boolean => series.every(({ values }) => values.every((value) => value === null))
