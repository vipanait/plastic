import { describe, expect, it } from 'vitest'
import { comparePeriods, comparisonPeriod, historyOf } from './comparison.ts'
import { type ItemPeriod, sumEntries } from './report.ts'
import { parseSize } from './size.ts'
import { addDays } from './work-date.ts'

describe('с каким периодом сравнивать', () => {
  it.each([
    ['days', 'previous', '2026-12-21', '2026-12-27', '2026-12-14', '2026-12-20'],
    ['days', 'previous', '2026-03-01', '2026-03-31', '2026-01-29', '2026-02-28'],
    ['month', 'previous', '2026-12-01', '2026-12-20', '2026-11-01', '2026-11-20'],
    ['month', 'previous', '2026-03-01', '2026-03-30', '2026-02-01', '2026-02-28'],
    ['month', 'previous', '2026-03-01', '2026-03-31', '2026-02-01', '2026-02-28'],
    ['month', 'previous', '2026-02-01', '2026-02-28', '2026-01-01', '2026-01-31'],
    ['month', 'previous', '2026-01-01', '2026-01-15', '2025-12-01', '2025-12-15'],
    ['days', 'year', '2026-12-21', '2026-12-27', '2025-12-21', '2025-12-27'],
    ['days', 'year', '2028-02-29', '2028-03-06', '2027-02-28', '2027-03-06'],
    ['days', 'year', '2028-02-23', '2028-02-29', '2027-02-23', '2027-02-28'],
    ['month', 'year', '2028-02-01', '2028-02-29', '2027-02-01', '2027-02-28'],
    ['month', 'year', '2029-02-01', '2029-02-28', '2028-02-01', '2028-02-29'],
    ['month', 'year', '2029-02-01', '2029-02-27', '2028-02-01', '2028-02-27'],
    ['days', 'year', '2026-01-01', '2026-12-31', '2025-01-01', '2025-12-31'],
  ] as const)('%s, %s: %s — %s против %s — %s', (kind, by, from, to, baseFrom, baseTo) => {
    expect(comparisonPeriod({ kind, from, to }, by)).toEqual({ from: baseFrom, to: baseTo })
  })
  it('недоступно: раньше 2000 года или пересекается с выбранным периодом', () => {
    expect(comparisonPeriod({ kind: 'month', from: '2000-01-01', to: '2000-01-31' }, 'previous')).toBe('too_early')
    expect(comparisonPeriod({ kind: 'days', from: '2000-12-30', to: '2001-01-02' }, 'year')).toBe('too_early')
    expect(comparisonPeriod({ kind: 'days', from: '2025-12-27', to: '2026-12-27' }, 'year')).toBe('overlap')
  })
  it('база не длиннее 366 дней для любого допустимого периода', () => {
    for (let from = '2023-02-20'; from < '2028-03-10'; from = addDays(from, 1)) {
      const base = comparisonPeriod({ kind: 'days', from, to: addDays(from, 365) }, 'year')
      if (typeof base !== 'string') expect(addDays(base.from, 366) > base.to).toBe(true)
    }
  })
})

const item = (kind: ItemPeriod['product']['kind'], change: Partial<ItemPeriod>, product: Partial<ItemPeriod['product']> = {}): ItemPeriod => ({
  product: { id: kind, kind, line: 'flexible', unit: 'kg', kgPerPack: null, isPpPack: false, size: kind === 'lem' ? parseSize('10X20') : null, ...product },
  closing: '0', ...sumEntries([]), ...change,
})
const known = { flowsFrom: '2026-01-01', closingFrom: '2025-12-31' }
const history = { finished: known, lem: known }
const BASE = { from: '2026-02-01', to: '2026-02-28' }

describe('изменения', () => {
  it('процент для производства и продаж, пункты для потерь, кг для остатка', () => {
    const now = [item('finished', { in: '1100', out: '1000', closing: '480' }), item('semi', { out: '1145.8333' }), item('lem', { in: '10', out: '5', closing: '3' })]
    const before = [item('finished', { in: '1000', out: '800', closing: '380' }), item('semi', { out: '1052.6316' }), item('lem', { in: '0', out: '5', closing: '3' })]
    expect(comparePeriods(now, before, BASE, history)).toEqual({
      finished: { produced: { base: '1000', difference: '100', percent: '10' }, sold: { base: '800', difference: '200', percent: '25' }, closing: { base: '380', difference: '100', percent: null }, since: null },
      // База равна нулю: процента нет, есть разница.
      lem: { produced: { base: '0', difference: '10', percent: null }, sold: { base: '5', difference: '0', percent: '0' }, closing: { base: '3', difference: '0', percent: null }, since: null },
      loss: { base: '5', difference: '-1' },
    })
  })
  it('потери вычитаются до округления, минуса у нуля нет', () => {
    const loss = (taken: string, produced: string) => [item('semi', { out: taken }), item('finished', { in: produced, out: '9999' })]
    // 4,04 % и 4,96 %: на экране 4,0 и 5,0, а разница 0,9.
    expect(comparePeriods(loss('10000', '9596'), loss('10000', '9504'), BASE, history).loss).toEqual({ base: '5', difference: '-0.9' })
    expect(comparePeriods(loss('10000', '9600'), loss('10000', '9598'), BASE, history).loss).toEqual({ base: '4', difference: '0' })
    expect(comparePeriods([item('finished', { out: '9998' })], [item('finished', { out: '9999' })], BASE, history).finished.sold!.percent).toBe('0')
  })
  it('без заготовок в одном из периодов потери не сравниваются', () => {
    const some = [item('semi', { out: '10' }), item('finished', { in: '9' })]
    const none = [item('finished', { in: '9' })]
    expect(comparePeriods(some, none, BASE, history).loss).toBeNull()
    expect(comparePeriods(none, some, BASE, history).loss).toBeNull()
  })
  it('отрицательная база: разница без процента', () => {
    expect(comparePeriods([item('finished', { in: '5' })], [item('finished', { in: '1', returned: '3' })], BASE, history).finished.produced).toEqual({ base: '-2', difference: '7', percent: null })
  })
  it('истории ещё нет: сравнивать не с чем, и это не ноль', () => {
    const rows = [item('finished', { in: '5', closing: '5' })]
    const compare = (flowsFrom: string | null, closingFrom: string | null) => comparePeriods(rows, [], BASE, { ...history, finished: { flowsFrom, closingFrom } }).finished
    expect(compare(null, null)).toEqual({ produced: null, sold: null, closing: null, since: null })
    expect(compare('2026-03-01', '2026-02-28')).toMatchObject({ produced: null, sold: null, closing: { base: '0', difference: '5' }, since: null })
    // Записи начались внутри базы: числа есть, но она неполная.
    expect(compare('2026-02-10', '2026-02-09')).toMatchObject({ produced: { base: '0', difference: '5' }, since: '2026-02-10' })
    expect(compare('2026-02-01', '2026-01-31').since).toBeNull()
  })
})

it('начало истории: первая запись или день после начального остатка', () => {
  const product = item('finished', {}).product
  const size = item('lem', {}).product
  expect(historyOf([
    { product, firstEntry: '2026-01-05', firstCount: '2026-01-02' }, { product, firstEntry: '2026-01-04', firstCount: null },
    { product: { ...size, size: parseSize('10X20 L') }, firstEntry: '2025-01-01', firstCount: null }, { product: size, firstEntry: null, firstCount: '2026-02-01' },
    { product: { ...product, kind: 'raw' }, firstEntry: '2024-01-01', firstCount: null },
  ])).toEqual({ finished: { flowsFrom: '2026-01-03', closingFrom: '2026-01-02' }, lem: { flowsFrom: '2026-02-02', closingFrom: '2026-02-01' } })
  expect(historyOf([]).finished).toEqual({ flowsFrom: null, closingFrom: null })
})
