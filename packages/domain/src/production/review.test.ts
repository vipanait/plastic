import { Decimal } from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { emptyProgress } from './day-entry.ts'
import { daysToReview, isLow } from './review.ts'

describe('дни без полных записей', () => {
  const day = (date: string, lem: number, jenis: number, roll = 0) => ({ ...emptyProgress, date, filled: { lem, jenis, roll } })
  const days = [day('2026-03-06', 2, 3), day('2026-03-05', 0, 0), day('2026-03-04', 0, 1), day('2026-03-03', 4, 0), day('2026-03-02', 1, 1)]
  it('видно, какой части не хватает; пропущенные даты тоже есть, сегодняшней нет', () => {
    expect(daysToReview({ from: '2026-03-02', to: '2026-03-10', today: '2026-03-08', first: '2026-01-01', firstRoll: null }, days)).toEqual([
      { date: '2026-03-07', status: 'empty', missing: ['lem', 'jenis'], stages: [] }, { date: '2026-03-05', status: 'empty', missing: ['lem', 'jenis'], stages: [] }, { date: '2026-03-04', status: 'partial', missing: ['lem'], stages: [] }, { date: '2026-03-03', status: 'partial', missing: ['jenis'], stages: [] },
    ])
  })
  it('с первого дня Roll PP нужна и она', () => {
    const list = [day('2026-03-04', 1, 1), day('2026-03-05', 1, 1, 2), day('2026-03-06', 1, 1), day('2026-03-07', 0, 1, 1)]
    expect(daysToReview({ from: '2026-03-04', to: '2026-03-07', today: '2026-03-08', first: '2026-01-01', firstRoll: '2026-03-05' }, list)).toEqual([
      { date: '2026-03-07', status: 'partial', missing: ['lem'], stages: [] }, { date: '2026-03-06', status: 'partial', missing: ['roll'], stages: [] },
    ])
  })
  it('день, внесённый на сайте: названы незаконченные этапы, отмеченный выходной не попадает', () => {
    const { sablon, raw, goods } = emptyProgress.stages
    const none = { filled: 0, mark: 'none' } as const
    const list = [
      { ...day('2026-03-03', 1, 0), imported: false, stages: { roll: none, sablon, lem: { filled: 1, mark: 'done' as const }, raw, goods } },
      { ...day('2026-03-02', 0, 0), imported: false, stages: { roll: none, sablon: none, lem: none, raw: none, goods: none } },
    ]
    expect(daysToReview({ from: '2026-03-02', to: '2026-03-03', today: '2026-03-08', first: '2026-01-01', firstRoll: null }, list)).toEqual([
      { date: '2026-03-03', status: 'partial', missing: [], stages: ['sablon', 'raw', 'goods'] },
    ])
  })
  it('дни до начала учёта не проверяются', () => {
    expect(daysToReview({ from: '2026-03-01', to: '2026-03-04', today: '2026-03-08', first: '2026-03-04', firstRoll: null }, days)).toEqual([{ date: '2026-03-04', status: 'partial', missing: ['lem'], stages: [] }])
    expect(daysToReview({ from: '2026-03-01', to: '2026-03-04', today: '2026-03-08', first: null, firstRoll: null }, [])).toEqual([])
    expect(daysToReview({ from: '2026-03-08', to: '2026-03-08', today: '2026-03-08', first: '2026-01-01', firstRoll: null }, [])).toEqual([])
  })
})

it('мало сырья: меньше семи полных дней или минус', () => {
  const low = (closing: string, cover: string | null) => isLow(closing, cover === null ? null : new Decimal(cover))
  expect([low('20', '2'), low('5', '0.5'), low('69.9', '6.99'), low('0', '0'), low('-1', '-0.1'), low('-1', null)]).toEqual(Array(6).fill(true))
  expect([low('70', '7'), low('0', null), low('5', null)]).toEqual([false, false, false])
})
