import { expect, it } from 'vitest'
import { type DayAmounts, emptyAmounts } from './day-entry.ts'
import { findWarnings, type Usual } from './day-warnings.ts'

const amounts = (change: Partial<DayAmounts>): DayAmounts => ({ ...emptyAmounts, ...change })
const usual = (change: Partial<Usual>): Usual => ({ inMax: '0', inCount: 0, outMax: '0', outCount: 0, entries: 0, inFilled: 0, outFilled: 0, ...change })
const large = { code: 'UNUSUALLY_LARGE', column: 'in' }

it.each([
  ['ровно вдвое больше', 'raw', '200', { inMax: '100', inCount: 5 }, []],
  ['больше чем вдвое', 'raw', '200.01', { inMax: '100', inCount: 5 }, [large]],
  ['мало записей, ниже порога', 'raw', '5000', { inMax: '1', inCount: 4 }, []],
  ['мало записей, выше порога', 'raw', '5000.01', { inMax: '1', inCount: 4 }, [large]],
  ['размер, ниже порога', 'lem', '325', {}, []],
  ['размер, выше порога', 'lem', '325.5', {}, [large]],
  ['рулон, ниже порога', 'roll', '650', {}, []],
  ['рулон, выше порога', 'roll', '650.5', {}, [large]],
  ['колонка почти не заполнялась', 'raw', '1', { entries: 20, inFilled: 1 }, [{ code: 'UNUSUAL_COLUMN', column: 'in' }]],
  ['колонка заполнялась иногда', 'raw', '1', { entries: 20, inFilled: 2 }, []],
  ['записей мало для вывода', 'raw', '1', { entries: 19, inFilled: 0 }, []],
] as const)('%s', (_, kind, value, history, expected) => {
  expect(findWarnings(kind, amounts({ in: value }), emptyAmounts, usual(history))).toEqual(expected)
})

it('расход проверяется так же', () => {
  const history = usual({ outMax: '10', outCount: 9, entries: 40, outFilled: 1 })
  expect(findWarnings('raw', amounts({ out: '21' }), emptyAmounts, history)).toEqual([
    { code: 'UNUSUALLY_LARGE', column: 'out' }, { code: 'UNUSUAL_COLUMN', column: 'out' },
  ])
})

it('прежнее число и расчёт системы вопросов не вызывают', () => {
  expect(findWarnings('raw', amounts({ in: '9000.0' }), amounts({ in: '9000' }), usual({}))).toEqual([])
  expect(findWarnings('raw', amounts({ in: '9000', inIsAuto: true }), emptyAmounts, usual({}))).toEqual([])
})
