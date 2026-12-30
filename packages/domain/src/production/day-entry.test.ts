import { describe, expect, it } from 'vitest'
import { checkAmounts, type DayAmounts, dayGaps, type DayProgress, dayStatus, emptyAmounts, emptyProgress, missingParts, sameAmounts, sumOfSizesL, withPrinting } from './day-entry.ts'
import { type DayStage, dayStages, type StageMark } from './day-stage.ts'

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
  const status = (lem: number, jenis: number, roll: number, firstRoll: string | null = null) => dayStatus('2026-03-05', { ...emptyProgress, filled: { lem, jenis, roll } }, firstRoll)
  expect([status(1, 1, 0), status(1, 0, 0), status(0, 1, 0), status(0, 0, 0)]).toEqual(['full', 'partial', 'partial', 'empty'])
  expect([status(1, 1, 0, '2026-03-06'), status(1, 1, 0, '2026-03-05'), status(1, 1, 1, '2026-03-05'), status(0, 0, 1, '2026-03-01')]).toEqual(['full', 'partial', 'full', 'partial'])
})

it('каких таблиц не хватает', () => {
  expect(missingParts('2026-03-05', { lem: 0, jenis: 2, roll: 0 }, null)).toEqual(['lem'])
  expect(missingParts('2026-03-05', { lem: 0, jenis: 2, roll: 0 }, '2026-03-01')).toEqual(['lem', 'roll'])
})

describe('день по этапам', () => {
  const day = (marks: Partial<Record<DayStage, StageMark>>, change: Partial<DayProgress> = {}): DayProgress => ({
    ...emptyProgress, imported: false, ...change,
    stages: Object.fromEntries(dayStages.map((stage) => [stage, { filled: 0, mark: marks[stage] ?? null }])) as DayProgress['stages'],
  })
  const all = { roll: 'done', sablon: 'none', lem: 'done', raw: 'done', goods: 'done' } as const
  const filled = { lem: 1, jenis: 1, roll: 1 }
  it('закончен, когда отмечен каждый этап; выходной тоже закончен', () => {
    expect(dayStatus('2026-03-05', day(all, { filled }), null)).toBe('full')
    expect(dayStatus('2026-03-05', day({ roll: 'none', sablon: 'none', lem: 'none', raw: 'none', goods: 'none' }), null)).toBe('full')
    expect(dayStatus('2026-03-05', day({ ...all, goods: undefined } as object, { filled }), null)).toBe('partial')
    expect(dayGaps('2026-03-05', day({ roll: 'done' }, { filled }), null)).toEqual({ missing: [], stages: ['sablon', 'lem', 'raw', 'goods'] })
  })
  it('числа во всех таблицах без отметок — ещё не конец, без чисел и отметок — пусто', () => {
    expect(dayStatus('2026-03-05', day({}, { filled }), null)).toBe('partial')
    expect(dayStatus('2026-03-05', day({}), null)).toBe('empty')
  })
  it('день из Excel оценивается по таблицам, пока на нём нет отметок', () => {
    expect(dayStatus('2026-03-05', day({}, { filled, imported: true }), null)).toBe('full')
    expect(dayStatus('2026-03-05', day({ lem: 'done' }, { filled, imported: true }), null)).toBe('partial')
  })
})

it('печать — часть расхода рулона, в каком бы порядке ни вносили', () => {
  const amounts = (out: string, outOther = '0', outReason: DayAmounts['outReason'] = null) => ({ ...emptyAmounts, out, outOther, outReason })
  expect(withPrinting(amounts('100'), '20', false)).toEqual(amounts('100', '20', 'sablon'))
  expect(withPrinting(amounts('0'), '20', false)).toEqual(amounts('20', '20', 'sablon'))
  expect(withPrinting(amounts('10'), '20', false)).toEqual(amounts('20', '20', 'sablon'))
  // Весь расход был печатью: исправление меняет его вместе с ней.
  expect(withPrinting(amounts('20', '20', 'sablon'), '15', false)).toEqual(amounts('15', '15', 'sablon'))
  expect(withPrinting(amounts('100', '20', 'sablon'), '0', false)).toEqual(amounts('100'))
  expect(withPrinting(amounts('20', '20', 'sablon'), '0', false)).toEqual(amounts('0'))
  // Общий расход сейчас вносит этап Roll PP: печать его не уменьшает.
  expect(withPrinting(amounts('20', '20', 'sablon'), '15', true)).toEqual(amounts('20', '15', 'sablon'))
  expect(withPrinting(amounts('20', '20', 'sablon'), '25', true)).toEqual(amounts('25', '25', 'sablon'))
})
