import { describe, expect, it } from 'vitest'
import { type ChartItem, chartParts, daysOfStock, periodCharts } from './report-charts.ts'
import { parseSize } from './size.ts'

describe('отрезки графика', () => {
  it('до двух недель — по дням', () => {
    expect(chartParts('2026-02-27', '2026-03-01')).toEqual({ step: 'day', parts: ['2026-02-27', '2026-02-28', '2026-03-01'].map((date) => ({ from: date, to: date })) })
    expect(chartParts('2026-03-01', '2026-03-14').parts).toHaveLength(14)
  })
  it('месяц — семидневками от начала, последняя короче', () => {
    expect(chartParts('2026-03-01', '2026-03-15')).toEqual({
      step: 'week', parts: [{ from: '2026-03-01', to: '2026-03-07' }, { from: '2026-03-08', to: '2026-03-14' }, { from: '2026-03-15', to: '2026-03-15' }],
    })
    expect(chartParts('2026-01-01', '2026-04-02').step).toBe('week')
  })
  it('длинный период — календарными месяцами', () => {
    expect(chartParts('2025-12-31', '2026-04-02')).toEqual({
      step: 'month', parts: [
        { from: '2025-12-31', to: '2025-12-31' }, { from: '2026-01-01', to: '2026-01-31' }, { from: '2026-02-01', to: '2026-02-28' },
        { from: '2026-03-01', to: '2026-03-31' }, { from: '2026-04-01', to: '2026-04-02' },
      ],
    })
  })
})

const item = (kind: ChartItem['product']['kind'], closing: string, entries: Partial<ChartItem['entries'][number]>[], product: Partial<ChartItem['product']> = {}): ChartItem => ({
  product: { id: kind, kind, line: null, unit: 'kg', kgPerPack: null, isPpPack: false, size: null, ...product }, closing,
  entries: entries.map((entry) => ({ date: '2026-03-01', in: '0', returned: '0', out: '0', outOther: '0', outReason: null, ...entry })),
})

describe('ряды и главные числа', () => {
  const charts = periodCharts([
    item('semi', '1', [{ out: '100' }, { date: '2026-03-02', out: '50', outOther: '10', outReason: 'defect' }], { line: 'flexible' }),
    item('finished', '4', [{ in: '38', returned: '2', out: '8' }, { date: '2026-03-02', in: '12', out: '5', outOther: '1', outReason: 'other' }], { line: 'flexible', unit: 'pack', kgPerPack: '2.5' }),
    item('finished', '3', [{ date: '2026-03-02', in: '5' }], { line: 'warna' }),
    item('lem', '30', [{ in: '200', out: '150' }], { size: parseSize('10X20') }),
    item('lem', '7', [{ in: '40', out: '40' }], { size: parseSize('10X20 L') }),
  ], '2026-03-01', '2026-03-03')

  it('упаковки переведены в кг, возвраты и другой расход не считаются, L и PP не входят', () => {
    expect(charts.summary).toEqual({
      finished: { produced: '125', sold: '30', closing: '13' }, lem: { produced: '200', sold: '150', closing: '30' }, loss: { kg: '20', percent: '14.3' },
    })
  })
  it('по отрезкам: пустой день — нули, без заготовок процента нет', () => {
    expect(charts.parts).toEqual([
      { from: '2026-03-01', to: '2026-03-01', finished: { produced: '90', sold: '20' }, lem: { produced: '200', sold: '150' }, losses: [{ line: 'flexible', percent: '10' }] },
      { from: '2026-03-02', to: '2026-03-02', finished: { produced: '35', sold: '10' }, lem: { produced: '0', sold: '0' }, losses: [{ line: 'flexible', percent: '25' }, { line: 'warna', percent: null }] },
      { from: '2026-03-03', to: '2026-03-03', finished: { produced: '0', sold: '0' }, lem: { produced: '0', sold: '0' }, losses: [] },
    ])
  })
  it('линия без заготовок не уменьшает потери остальных', () => {
    const { loss } = periodCharts([
      item('semi', '0', [{ out: '100' }], { line: 'flexible' }), item('finished', '0', [{ in: '95' }], { line: 'flexible' }), item('finished', '0', [{ in: '50' }], { line: 'warna' }),
    ], '2026-03-01', '2026-03-01').summary
    expect(loss).toEqual({ kg: '5', percent: '5' })
  })
  it('переработки не было — потерь нет', () => expect(periodCharts([], '2026-03-01', '2026-03-01').summary.loss).toEqual({ kg: '0', percent: null }))
})

it('на сколько дней хватит сырья: полные дни, другой расход не считается', () => {
  expect(daysOfStock('100', [{ out: '200', outOther: '20' }, { out: '30', outOther: '0' }])).toBe(14)
  expect(daysOfStock('0', [{ out: '1', outOther: '0' }])).toBe(0)
  expect(daysOfStock('100', [{ out: '5', outOther: '5' }])).toBeNull()
})
