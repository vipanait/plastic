import { describe, expect, it } from 'vitest'
import type { ItemPeriod } from './report.ts'
import { type ChartItem, chartParts, fullDays, periodCharts, periodDetails, stockCover } from './report-charts.ts'
import { parseSize } from './size.ts'
import { addDays } from './work-date.ts'

const plus = (from: string, days: number) => addDays(from, days - 1)
describe('отрезки графика', () => {
  it.each([
    [1, 'day', 1], [7, 'day', 7], [28, 'day', 28], [29, 'day', 29], [30, 'day', 30], [31, 'day', 31], [32, 'week', 5], [92, 'week', 14],
    [93, 'month', 4], [365, 'month', 12], [366, 'month', 13],
  ] as const)('%i дней: %s, отрезков %i', (days, step, count) => {
    const { step: chosen, parts } = chartParts('2026-01-01', plus('2026-01-01', days))
    expect([chosen, parts.length]).toEqual([step, count])
    // Отрезки идут подряд и покрывают весь период.
    expect([parts[0]!.from, parts.at(-1)!.to]).toEqual(['2026-01-01', plus('2026-01-01', days)])
    parts.slice(1).forEach((part, index) => expect(part.from).toBe(addDays(parts[index]!.to, 1)))
  })
  it('недели считаются от начала периода, последняя короче', () => {
    expect(chartParts('2026-03-01', '2026-04-01').parts.slice(-2)).toEqual([{ from: '2026-03-22', to: '2026-03-28' }, { from: '2026-03-29', to: '2026-04-01' }])
    expect(chartParts('2026-03-01', '2026-03-15', 'week').parts).toEqual([{ from: '2026-03-01', to: '2026-03-07' }, { from: '2026-03-08', to: '2026-03-14' }, { from: '2026-03-15', to: '2026-03-15' }])
  })
  it('длинный период — календарными месяцами, в том числе через год', () => {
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

describe('те же ряды неделями', () => {
  const rows = [
    item('semi', '0', [{ date: '2026-03-02', out: '100' }, { date: '2026-03-04', out: '900' }], { line: 'flexible' }),
    item('finished', '0', [{ date: '2026-03-02', in: '90' }, { date: '2026-03-04', in: '900', out: '5.5' }], { line: 'flexible' }),
    item('lem', '0', [{ date: '2026-03-09', in: '7', out: '3' }], { size: parseSize('10X20') }),
  ]
  it('процент недели — от масс, а не среднее дневных', () => {
    const { step, parts, weekly } = periodCharts(rows, '2026-03-01', '2026-03-31')
    expect(step).toBe('day')
    expect(parts.filter(({ losses }) => losses.length > 0).map(({ losses }) => losses[0]!.percent)).toEqual(['10', '0'])
    expect(weekly).toHaveLength(5)
    expect(weekly![0]).toEqual({ from: '2026-03-01', to: '2026-03-07', finished: { produced: '990', sold: '5.5' }, lem: { produced: '0', sold: '0' }, losses: [{ line: 'flexible', percent: '1' }] })
  })
  it.each([[7, false], [8, true], [31, true], [32, false]])('период %i дней: есть недели — %s', (days, exists) => {
    expect(periodCharts(rows, '2026-03-01', plus('2026-03-01', days)).weekly !== null).toBe(exists)
  })
  it.each([31, 60, 200])('сумма отрезков равна главным числам, период %i дней', (days) => {
    const { parts, weekly, summary } = periodCharts(rows, '2026-03-01', plus('2026-03-01', days))
    for (const list of [parts, weekly ?? parts]) for (const group of ['finished', 'lem'] as const) for (const metric of ['produced', 'sold'] as const) {
      expect(list.reduce((sum, part) => sum + Number(part[group][metric]), 0)).toBe(Number(summary[group][metric]))
    }
  })
})

describe('из чего сложилось главное число', () => {
  const part = (id: string, kind: ItemPeriod['product']['kind'], change: Partial<ItemPeriod>, product: Partial<ItemPeriod['product']> = {}): ItemPeriod => ({
    product: { id, kind, line: null, unit: 'kg', kgPerPack: null, isPpPack: false, size: null, ...product }, in: '0', returned: '0', out: '0', closing: '0', ...change,
    outOther: { longsong: '0', remelt: '0', defect: '0', sablon: '0', other: '0', ...change.outOther },
  })
  const rows = [
    part('pack', 'finished', { in: '12', returned: '2', out: '5', outOther: { other: '1' } as never, closing: '3' }, { unit: 'pack', kgPerPack: '2.5' }),
    part('still', 'finished', { closing: '40' }), part('empty', 'finished', {}), part('roll', 'semi', { in: '100', closing: '9' }), part('bs', 'waste', { in: '8' }),
    part('pp', 'raw', { in: '30' }, { isPpPack: true }),
    part('size', 'lem', { in: '10.1', out: '4', closing: '6.1' }, { size: parseSize('10X20') }), part('sizeL', 'lem', { in: '50', out: '50', closing: '1' }, { size: parseSize('9X20 L') }),
    part('sizePP', 'lem', { in: '20', closing: '2' }, { size: parseSize('9X20 PP') }),
  ]
  it('только своя группа: без заготовок, отходов и PP PACK, у Mesin Lem без L и PP', () => {
    expect(periodDetails(rows, 'produced', 'finished')).toEqual({ items: [{ productId: 'pack', qty: '10', kg: '25' }], kg: '25' })
    expect(periodDetails(rows, 'sold', 'finished')).toEqual({ items: [{ productId: 'pack', qty: '4', kg: '10' }], kg: '10' })
    expect(periodDetails(rows, 'produced', 'lem')).toEqual({ items: [{ productId: 'size', qty: '10.1', kg: '10.1' }], kg: '10.1' })
    expect(periodDetails(rows, 'sold', 'lem').kg).toBe('4')
  })
  it('остаток: и позиции без движения', () => {
    expect(periodDetails(rows, 'closing', 'finished')).toEqual({ items: [{ productId: 'pack', qty: '3', kg: '7.5' }, { productId: 'still', qty: '40', kg: '40' }], kg: '47.5' })
    expect(periodDetails(rows, 'closing', 'lem')).toEqual({ items: [{ productId: 'size', qty: '6.1', kg: '6.1' }], kg: '6.1' })
  })
})

it('на сколько дней хватит сырья: полные дни, другой расход не считается', () => {
  expect(fullDays(stockCover('100', [{ out: '200', outOther: '20' }, { out: '30', outOther: '0' }])!)).toBe(14)
  expect(fullDays(stockCover('0', [{ out: '1', outOther: '0' }])!)).toBe(0)
  expect(stockCover('100', [{ out: '5', outOther: '5' }])).toBeNull()
})
