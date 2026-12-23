import type { ReportDays, TotalsReport } from '@plastic/contracts'
import type { Api } from '../../shared/api-client.ts'
import { splitByMonths } from './periods.ts'

export interface ExportMonth { month: string; from: string; to: string; jenis: ReportDays; lem: ReportDays }
export interface ExportData { from: string; to: string; months: ExportMonth[]; totals: TotalsReport }

/** Читает период по месяцам: ответ с целым годом был бы слишком большим. progress — от 0 до 100. */
export async function loadExport(api: Pick<Api, 'reportDays' | 'reportTotals'>, from: string, to: string, progress: (percent: number) => void): Promise<ExportData> {
  const parts = splitByMonths(from, to)
  const totals = await api.reportTotals(from, to)
  const months: ExportMonth[] = []
  for (const part of parts) {
    progress((months.length / parts.length) * 100)
    const [jenis, lem] = await Promise.all([api.reportDays(part.from, part.to, 'jenis'), api.reportDays(part.from, part.to, 'lem')])
    months.push({ ...part, jenis, lem })
  }
  progress(100)
  return { from, to, months, totals }
}
