import { expect, it } from 'vitest'
import { datesBetween, monthPeriod, shiftMonth, splitByMonths } from './months.ts'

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
