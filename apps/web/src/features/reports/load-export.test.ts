import type { ReportDays } from '@plastic/contracts'
import { expect, it, vi } from 'vitest'
import { totals } from '../../../test/reports.ts'
import { DataChangingError, loadExport } from './load-export.ts'

const lem = (closing: string) => totals({ lem: { ...totals().lem, closing } })
const reportDays = async (from: string, to: string): Promise<ReportDays> => ({ from, to, products: [] })
const load = (answers: string[]) => {
  const reportTotals = vi.fn(async () => lem(answers.length > 1 ? answers.shift()! : answers[0]!))
  return { reportTotals, done: loadExport({ reportDays, reportTotals }, '2026-01-31', '2026-02-01', () => {}) }
}

it('данные изменились во время чтения: файл читается заново целиком', async () => {
  const { reportTotals, done } = load(['1', '2'])
  const data = await done
  expect([data.totals.lem.closing, data.months.map((month) => month.month)]).toEqual(['2', ['2026-01', '2026-02']])
  expect(reportTotals).toHaveBeenCalledTimes(3)
})

it('данные меняются всё время: вместо расходящихся листов ошибка', async () => {
  await expect(load(['1', '2', '3', '4', '5']).done).rejects.toThrow(DataChangingError)
})
