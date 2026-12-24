import { expect, it } from 'vitest'
import { type DayAmounts, emptyAmounts } from './day-entry.ts'
import { closingBalance, firstShortage, keepsBalance, type StockLine } from './day-stock.ts'

const day = '2026-03-10'
const out = (value: string): DayAmounts => ({ ...emptyAmounts, out: value })
const line = (change: Partial<StockLine> = {}): StockLine => ({ opening: '10', count: null, later: [], ...change })
const later = [{ date: '2026-03-12', in: '0', out: '5' }]

it('остаток на конец дня', () => {
  expect(closingBalance(line({ opening: '0.1' }), { ...emptyAmounts, in: '0.2' })).toBe('0.3')
  expect(closingBalance(line({ count: '7' }), out('5'))).toBe('7')
})

it.each([
  ['хватает ровно', line(), '0', '10', null],
  ['не хватает в этот день', line(), '0', '11', day],
  ['не хватает позже', line({ later }), '0', '6', '2026-03-12'],
  ['позже хватает благодаря приходу', line({ later: [{ date: '2026-03-11', in: '5', out: '0' }, ...later] }), '0', '10', null],
  ['было меньше нуля, не изменилось', line({ opening: '-3' }), '0', '0', null],
  ['было меньше нуля, стало лучше', line({ opening: '0' }), '3', '2', null],
  ['было меньше нуля, стало хуже', line({ opening: '0' }), '3', '4', day],
  ['пересчёт в этот день закрывает расчёт', line({ count: '7', later }), '0', '500', null],
] as const)('%s', (_, stock, before, after, expected) => {
  expect(firstShortage(day, stock, out(before), out(after))).toBe(expected)
})

it('уменьшение прихода тоже проверяется', () => {
  expect(firstShortage(day, line({ opening: '0', later }), { ...emptyAmounts, in: '5' }, { ...emptyAmounts, in: '4' })).toBe('2026-03-12')
})

it.each([
  ['приход и расход выросли одинаково', line(), { in: '4', out: '4' }, true],
  ['остаток вырос', line(), { in: '4', out: '3' }, false],
  ['остаток уменьшился', line(), { in: '3', out: '4' }, false],
  ['день закрыт пересчётом', line({ count: '7' }), { in: '9', out: '0' }, true],
] as const)('правка не меняет остаток: %s', (_, stock, next, expected) => {
  expect(keepsBalance(stock, { ...emptyAmounts, in: '3', out: '3' }, { ...emptyAmounts, ...next })).toBe(expected)
})
