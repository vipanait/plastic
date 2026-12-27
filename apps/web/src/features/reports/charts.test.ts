import type { ReportCharts } from '@plastic/contracts'
import { expect, it } from 'vitest'
import { totals } from '../../../test/reports.ts'
import { flowData, isEmpty, lossData, partLabel } from './charts.ts'

it('подпись отрезка: день, семь дней, месяц', () => {
  expect(partLabel({ from: '2026-12-24', to: '2026-12-24' }, 'day', 'id')).toBe('24 Des')
  expect(partLabel({ from: '2026-12-01', to: '2026-12-07' }, 'week', 'id')).toMatch(/^1\s?–\s?7 Des$/)
  expect(partLabel({ from: '2026-12-01', to: '2026-12-24' }, 'month', 'en')).toBe('Dec 2026')
})

it('ноль потерь — данные, а ноль производства и продаж — их отсутствие', () => {
  const flow = { produced: '0', sold: '0' }
  const charts: ReportCharts = {
    ...totals().charts,
    parts: [{ from: '2026-03-01', to: '2026-03-01', finished: flow, lem: flow, losses: [{ line: 'warna', percent: '0' }, { line: 'flexible', percent: null }] }],
  }
  const t = (key: string) => key
  expect(lossData(charts, 'en', t).series.map(({ label, values }) => [label, values])).toEqual([['line.warna', [0]]])
  expect(isEmpty(lossData(charts, 'en', t))).toBe(false)
  expect(isEmpty(flowData(charts, 'finished', 'en', t))).toBe(true)
})
