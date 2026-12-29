import type { ReportDays, ReportSection, TotalsReport } from '@plastic/contracts'
import type { Api } from '../../shared/api-client.ts'
import { splitByMonths } from './periods.ts'

export interface ExportMonth { month: string; from: string; to: string; parts: Record<ReportSection, ReportDays> }
export interface ExportData { from: string; to: string; months: ExportMonth[]; totals: TotalsReport }

/** Данные меняются быстрее, чем читаются. */
export class DataChangingError extends Error {}
const ATTEMPTS = 3

/**
 * Читает период по месяцам: ответ с целым годом был бы слишком большим. Итоги читаются до и после месяцев. Если они
 * разошлись, данные за это время поменялись, и всё читается заново: листы одного файла должны совпадать.
 * progress — от 0 до 100.
 */
export async function loadExport(api: Pick<Api, 'reportDays' | 'reportTotals'>, from: string, to: string, progress: (percent: number) => void): Promise<ExportData> {
  const parts = splitByMonths(from, to)
  let totals = await api.reportTotals(from, to)
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const months: ExportMonth[] = []
    for (const part of parts) {
      progress((months.length / parts.length) * 100)
      const [jenis, lem, roll] = await Promise.all((['jenis', 'lem', 'roll'] as const).map((section) => api.reportDays(part.from, part.to, section)))
      months.push({ ...part, parts: { jenis: jenis!, lem: lem!, roll: roll! } })
    }
    const fresh = await api.reportTotals(from, to)
    if (JSON.stringify(fresh) === JSON.stringify(totals)) {
      progress(100)
      return { from, to, months, totals }
    }
    totals = fresh
  }
  throw new DataChangingError()
}
