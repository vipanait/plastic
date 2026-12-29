import { expect, it } from 'vitest'
import { checkAmounts, type DayAmounts, dayStatus, emptyAmounts, missingParts, sameAmounts, sumOfSizesL } from './day-entry.ts'

const amounts = (change: Partial<DayAmounts>): DayAmounts => ({ ...emptyAmounts, ...change })

it('количества приводятся к одной записи', () => {
  expect(checkAmounts(amounts({ in: '36.30', returned: '0.00', out: '007' }))).toEqual(amounts({ in: '36.3', out: '7' }))
})

it.each([
  ['возврат больше прихода', { in: '5', returned: '6' }, 'INVALID_PARTS'],
  ['другой расход больше расхода', { out: '5', outOther: '6', outReason: 'defect' }, 'INVALID_PARTS'],
  ['другой расход без причины', { out: '5', outOther: '1' }, 'INVALID_PARTS'],
  ['причина без другого расхода', { out: '5', outReason: 'defect' }, 'INVALID_PARTS'],
  ['меньше нуля', { in: '-1' }, 'INVALID_QUANTITY'],
  ['три знака', { out: '1.234' }, 'INVALID_QUANTITY'],
  ['запятая', { out: '1,5' }, 'INVALID_QUANTITY'],
] as const)('%s — ошибка', (_, change, code) => {
  expect(() => checkAmounts(amounts(change))).toThrowError(expect.objectContaining({ code }))
})

it('части могут равняться целому', () => {
  const all = amounts({ in: '5', returned: '5', out: '4', outOther: '4', outReason: 'other' })
  expect(checkAmounts(all)).toEqual(all)
})

it('записи сравниваются по значению, а не по написанию', () => {
  expect(sameAmounts(amounts({ in: '5.00' }), amounts({ in: '5' }))).toBe(true)
  expect(sameAmounts(amounts({ in: '5' }), amounts({ in: '5', inIsAuto: true }))).toBe(false)
  expect(sameAmounts(amounts({ out: '5', outOther: '1', outReason: 'defect' }), amounts({ out: '5', outOther: '1', outReason: 'other' }))).toBe(false)
})

it('приход PP PACK — сумма размеров L, другие размеры не входят', () => {
  expect(sumOfSizesL([{ mark: 'L', in: '0.1' }, { mark: 'L', in: '0.2' }, { mark: 'PP', in: '5' }, { mark: null, in: '7' }])).toBe('0.3')
  expect(sumOfSizesL([])).toBe('0')
})

it('статус дня: до первой записи Roll PP хватает двух таблиц, с этого дня нужны три', () => {
  const status = (lem: number, jenis: number, roll: number, firstRoll: string | null = null) => dayStatus('2026-03-05', { lem, jenis, roll }, firstRoll)
  expect([status(1, 1, 0), status(1, 0, 0), status(0, 1, 0), status(0, 0, 0)]).toEqual(['full', 'partial', 'partial', 'empty'])
  expect([status(1, 1, 0, '2026-03-06'), status(1, 1, 0, '2026-03-05'), status(1, 1, 1, '2026-03-05'), status(0, 0, 1, '2026-03-01')]).toEqual(['full', 'partial', 'full', 'partial'])
})

it('каких таблиц не хватает', () => {
  expect(missingParts('2026-03-05', { lem: 0, jenis: 2, roll: 0 }, null)).toEqual(['lem'])
  expect(missingParts('2026-03-05', { lem: 0, jenis: 2, roll: 0 }, '2026-03-01')).toEqual(['lem', 'roll'])
})
