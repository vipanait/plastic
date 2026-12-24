import { expect, it } from 'vitest'
import { datesBetween, gridParts, isPeriod, monthPeriod, neighbour, periodOf, periodQuery, shiftMonth, splitByMonths } from './periods.ts'

it('соседние месяцы через границу года', () => {
  expect([shiftMonth('2026-01', -1), shiftMonth('2025-12', 1), shiftMonth('2026-03', -15)]).toEqual(['2025-12', '2026-01', '2024-12'])
})
it('месяц целиком, текущий — до сегодня', () => {
  expect(monthPeriod('2028-02', '2028-03-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' })
  expect(monthPeriod('2026-03', '2026-03-10')).toEqual({ from: '2026-03-01', to: '2026-03-10' })
})
it('период делится по месяцам, края не выходят за период', () => {
  expect(splitByMonths('2025-12-30', '2026-02-02')).toEqual([
    { month: '2025-12', from: '2025-12-30', to: '2025-12-31' }, { month: '2026-01', from: '2026-01-01', to: '2026-01-31' }, { month: '2026-02', from: '2026-02-01', to: '2026-02-02' },
  ])
  expect(splitByMonths('2026-03-05', '2026-03-05')).toEqual([{ month: '2026-03', from: '2026-03-05', to: '2026-03-05' }])
})
it('все даты периода', () => expect(datesBetween('2026-02-27', '2026-03-01')).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']))

const TODAY = '2026-03-10'
it('период из адреса: без него текущий месяц, неверная дата заменяется сегодняшним днём', () => {
  const at = (query: Record<string, unknown>) => { const { kind, from, to } = periodOf(periodQuery(query), TODAY); return [kind, from, to] }
  expect(at({})).toEqual(['month', '2026-03-01', TODAY])
  expect(at({ period: 'day' })).toEqual(['day', TODAY, TODAY])
  expect(at({ date: '2026-03-01' })).toEqual(['day', '2026-03-01', '2026-03-01'])
  expect(at({ date: ['2026-03-01', '2026-03-02'], period: 'year' })).toEqual(['month', '2026-03-01', TODAY])
  expect(at({ date: '2026-03-11' })).toEqual(['day', TODAY, TODAY])
  expect(at({ period: 'week', date: '2026-03-03' })).toEqual(['week', '2026-02-25', '2026-03-03'])
  expect(at({ period: 'month', date: '2026-02-10' })).toEqual(['month', '2026-02-01', '2026-02-28'])
  expect(at({ period: 'range', from: '2026-01-05', to: '2026-02-02' })).toEqual(['range', '2026-01-05', '2026-02-02'])
  expect(at({ period: 'range', from: '2026-02-05', to: '2026-02-02' })).toEqual(['range', TODAY, TODAY])
})
it('соседний период не уходит дальше сегодняшнего', () => {
  const near = (kind: string, date: string, by: 1 | -1) => neighbour(periodOf(periodQuery({ period: kind, date }), TODAY), by, TODAY)
  expect([near('day', '2026-03-01', -1), near('week', '2026-03-08', 1), near('week', '2026-03-08', -1)]).toEqual(['2026-02-28', TODAY, '2026-03-01'])
  expect([near('month', '2026-03-10', -1), near('month', '2026-02-28', 1), near('month', '2026-01-31', 1)]).toEqual(['2026-02-28', TODAY, '2026-02-28'])
})
it('период: порядок, длина до 366 дней, не в будущем', () => {
  expect([['2025-03-10', TODAY], ['2025-03-09', TODAY], ['2026-03-02', '2026-03-01'], [TODAY, '2026-03-11'], ['', TODAY], ['1999-12-31', '2000-01-02']].map(([from, to]) => isPeriod(from!, to!, TODAY))).toEqual([true, false, false, false, false, false])
})
it('таблица по дням: до 31 дня целиком, дальше по месяцам', () => {
  expect(gridParts('2026-01-20', '2026-02-19')).toHaveLength(1)
  expect(gridParts('2026-01-20', '2026-02-20').map((part) => part.from)).toEqual(['2026-01-20', '2026-02-01'])
})
