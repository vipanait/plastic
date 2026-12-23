import type { SheetKind } from './sheets.ts'

interface Difference { name: string; date: string; excel: string; computed: string }

export interface ImportReport {
  firstDate: string
  lastDate: string
  products: number
  hidden: string[]
  entries: Record<SheetKind, number>
  days: number
  /** Начальные остатки самого раннего листа. */
  openings: number
  renamed: { from: string; to: string }[]
  merged: { sheet: string; name: string; rows: number[] }[]
  /** Пересчёты там, где остаток в Excel разошёлся с расчётом. */
  corrections: Difference[]
  /** Остаток исправлен после последнего дня с движением: не переносится. */
  ignored: Difference[]
  /** На последний день в Excel нет остатка, а по расчёту он есть: в файле забыли формулу. */
  blank: { name: string; computed: string }[]
  ppPack: { date: string; excel: string; sizes: string }[]
  /** Дни между первым и последним, которых в файлах нет. */
  missing: { kind: SheetKind; date: string }[]
  months: { kind: SheetKind; month: string; in: string; out: string }[]
  notes: string[]
}

export const kindNames: Readonly<Record<SheetKind, string>> = { jenis: 'Jenis Barang', lem: 'Mesin Lem' }

export function formatReport(report: ImportReport): string {
  const section = (title: string, lines: string[]) => (lines.length === 0 ? [] : ['', `${title} (${lines.length}):`, ...lines.map((line) => `  ${line}`)])
  const difference = ({ name, date, excel, computed }: Difference) => `${name}, ${date}: в Excel ${excel}, по расчёту ${computed}`
  return [
    `Период: ${report.firstDate} — ${report.lastDate}, дней с записями: ${report.days}`,
    `Позиций: ${report.products}, из них сразу скрыто: ${report.hidden.length}`,
    `Записей: ${kindNames.jenis} — ${report.entries.jenis}, ${kindNames.lem} — ${report.entries.lem}`,
    `Начальных остатков: ${report.openings}`,
    ...section('Названия исправлены', report.renamed.map(({ from, to }) => `${from} → ${to}`)),
    ...section('Одинаковые строки сложены', report.merged.map(({ sheet, name, rows }) => `${name}: лист ${sheet}, строки ${rows.join(', ')}`)),
    ...section('Созданы пересчёты, остаток в Excel исправлен вручную', report.corrections.map(difference)),
    ...section('Правки остатка после последнего дня, не перенесены', report.ignored.map(difference)),
    ...section('На последний день в Excel нет остатка, взят расчёт', report.blank.map(({ name, computed }) => `${name}: по расчёту ${computed}`)),
    ...section('Приход PP PACK не равен сумме размеров L', report.ppPack.map(({ date, excel, sizes }) => `${date}: в Excel ${excel}, сумма L ${sizes}`)),
    ...section('Дней нет в файле', report.missing.map(({ kind, date }) => `${kindNames[kind]}: ${date}`)),
    ...section('Скрыты: нет движения и остатка', report.hidden),
    ...section('Суммы по месяцам', report.months.map(({ kind, month, in: income, out }) => `${month} ${kindNames[kind]}: приход ${income}, расход ${out}`)),
    ...section('Заметки из файлов, перенесите нужное вручную', report.notes),
  ].join('\n')
}
