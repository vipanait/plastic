import { type SheetKind, sheetKinds } from './sheets.ts'

interface Difference { name: string; date: string; excel: string; computed: string }

export interface ImportReport {
  /** Первый и последний день с движением в каждой таблице. */
  periods: Partial<Record<SheetKind, { first: string; last: string }>>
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
  /** Начальный остаток на листе пустой, а по расчёту он есть. */
  blankOpenings: { name: string; sheet: string; computed: string }[]
  /** Остаток исправлен после последнего дня с движением: не переносится. Каждая позиция один раз. */
  ignored: Difference[]
  /** На последний день в Excel нет остатка, а по расчёту он есть: в файле забыли формулу. */
  blank: { name: string; computed: string }[]
  ppPack: { date: string; excel: string; sizes: string }[]
  /** Дни между первым и последним, которых в файлах нет. */
  missing: { kind: SheetKind; date: string }[]
  months: { kind: SheetKind; month: string; in: string; out: string }[]
  rounded: string[]
  restored: string[]
  notes: string[]
  /** Пропущенные колонки прошлого месяца. */
  leftovers: string[]
  /** Листы пересчёта склада, которые не перенесены. */
  countSheets: { sheet: string; numbers: number }[]
}

export const kindNames: Readonly<Record<SheetKind, string>> = { jenis: 'Jenis Barang', lem: 'Mesin Lem', roll: 'Roll PP', pp: 'Jenis PP' }

export function formatReport(report: ImportReport): string {
  const section = (title: string, lines: string[]) => (lines.length === 0 ? [] : ['', `${title} (${lines.length}):`, ...lines.map((line) => `  ${line}`)])
  const difference = ({ name, date, excel, computed }: Difference) => `${name}, ${date}: в Excel ${excel}, по расчёту ${computed}`
  const periods = sheetKinds.flatMap((kind) => (report.periods[kind] ? [{ kind, ...report.periods[kind] }] : []))
  return [
    ...periods.map(({ kind, first, last }) => `${kindNames[kind]}: ${first} — ${last}`),
    ...(new Set(periods.map((period) => period.last)).size > 1
      ? ['ВНИМАНИЕ: таблицы кончаются в разные дни. Проверьте, что все файлы скачаны сегодня.']
      : []),
    ...report.countSheets.map(({ sheet, numbers }) => `ВНИМАНИЕ: лист ${sheet} не перенесён, чисел на нём: ${numbers}. Если это пересчёт склада, внесите его на сайте.`),
    `Дней с записями: ${report.days}`,
    `Позиций: ${report.products}, из них сразу скрыто: ${report.hidden.length}`,
    `Записей: ${sheetKinds.map((kind) => `${kindNames[kind]} — ${report.entries[kind]}`).join(', ')}`,
    `Начальных остатков: ${report.openings}`,
    ...section('Названия исправлены', report.renamed.map(({ from, to }) => `${from} → ${to}`)),
    ...section('Одинаковые строки сложены', report.merged.map(({ sheet, name, rows }) => `${name}: лист ${sheet}, строки ${rows.join(', ')}`)),
    ...section('Созданы пересчёты: остаток в Excel не совпал с расчётом', report.corrections.map(difference)),
    ...section('Начальный остаток пустой, взят расчёт', report.blankOpenings.map(({ name, sheet, computed }) => `${name}: ${sheet}, по расчёту ${computed}`)),
    ...section('Остаток не совпал после последнего дня с движением, не перенесено', report.ignored.map(difference)),
    ...section('На последний день в Excel нет остатка, взят расчёт', report.blank.map(({ name, computed }) => `${name}: по расчёту ${computed}`)),
    ...section('Приход PP PACK не равен сумме размеров L', report.ppPack.map(({ date, excel, sizes }) => `${date}: в Excel ${excel}, сумма L ${sizes}`)),
    ...section('Дней нет в файле', ranges(report.missing)),
    ...section('Скрыты: нет движения и остатка', report.hidden),
    ...section('Суммы по месяцам', report.months.map(({ kind, month, in: income, out }) => `${month} ${kindNames[kind]}: приход ${income}, расход ${out}`)),
    ...section('Excel превратил число в дату или текст, прочитано так', report.restored),
    ...section('Колонки прошлого месяца пропущены, их движение уже есть на своём листе', report.leftovers),
    ...section('Округлено до двух знаков', report.rounded),
    ...section('Заметки из файлов, перенесите нужное вручную', report.notes),
  ].join('\n')
}

/** Дни подряд одной строкой. */
function ranges(missing: ImportReport['missing']): string[] {
  const found: { kind: SheetKind; first: string; last: string }[] = []
  for (const { kind, date } of missing) {
    const open = found.at(-1)
    if (open?.kind === kind && Date.parse(date) - Date.parse(open.last) === 86_400_000) open.last = date
    else found.push({ kind, first: date, last: date })
  }
  return found.map(({ kind, first, last }) => `${kindNames[kind]}: ${first}${first === last ? '' : ` — ${last}`}`)
}
