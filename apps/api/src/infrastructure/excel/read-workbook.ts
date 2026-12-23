import { basename } from 'node:path'
import ExcelJS from 'exceljs'
import { ImportProblem, type Sheet, type SheetDay, type SheetKind, type SheetRow } from '../../application/production/import/sheets.ts'

const titles: Readonly<Record<string, SheetKind>> = { 'JENIS BARANG': 'jenis', 'UKURAN M.LEM': 'lem' }
const DAY = 86_400_000

/** Читает файл фабрики. Устройство листа описано в PRD-11. Все ошибки собираются в одно сообщение. */
export async function readWorkbook(path: string): Promise<Sheet[]> {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  const problems: string[] = []
  const sheets = book.worksheets.filter((sheet) => sheet.actualRowCount > 0).flatMap((sheet) => readSheet(sheet, basename(path), problems) ?? [])
  if (problems.length > 0) throw new ImportProblem(problems)
  return sheets
}

function readSheet(sheet: ExcelJS.Worksheet, file: string, problems: string[]): Sheet | null {
  const title = sheet.name.trim()
  const report = (cell: ExcelJS.Cell, problem: string) => void problems.push(`${title}!${cell.address}: ${problem}`)
  const kind = titles[words(sheet.getCell('A1')).toUpperCase()]
  if (!kind) {
    report(sheet.getCell('A1'), 'ожидается JENIS BARANG или UKURAN M.LEM')
    return null
  }

  const days: { date: string; column: number }[] = []
  /** Подготовленные блоки MASUK без даты. */
  const undated: number[] = []
  for (let column = 2; column <= sheet.columnCount; column++) {
    const cell = sheet.getCell(1, column)
    const value = own(cell) ? plain(cell) : null
    if (value instanceof Date) {
      const date = value.toISOString().slice(0, 10)
      const previous = days.at(-1)?.date
      // Пропущенный день бывает, а скачок назад или на месяцы вперёд — ошибка в дате.
      if (previous && (date <= previous || Date.parse(date) - Date.parse(previous) > 7 * DAY)) report(cell, `дата ${date} стоит после ${previous}`)
      if (words(sheet.getCell(2, column + 2)).toUpperCase() !== 'SALDO') report(sheet.getCell(2, column + 2), 'ожидается SALDO')
      days.push({ date, column })
    } else if (words(sheet.getCell(2, column)).toUpperCase() === 'MASUK') undated.push(column)
  }
  if (days.length === 0) {
    report(sheet.getCell('C1'), 'нет ни одной даты')
    return null
  }

  let calculated = false
  let empty: ExcelJS.Cell | undefined
  const number = (cell: ExcelJS.Cell): number | null => {
    const value = own(cell) ? plain(cell) : null
    if (cell.type === ExcelJS.ValueType.Formula) {
      if (value === undefined) empty ??= cell
      else calculated = true
    }
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return null
    if (typeof value !== 'number') report(cell, `ожидается число, стоит «${words(cell)}»`)
    else if (Math.round(value * 100) < 0) report(cell, `отрицательное число ${value}`)
    // «+ 0» убирает минус ноль.
    else return Math.round(value * 100) + 0
    return null
  }

  const named: { row: number; name: string }[] = []
  const unnamed: number[] = []
  for (let row = 3; row <= sheet.rowCount; row++) {
    const cell = sheet.getCell(row, 1)
    const name = cell.type === ExcelJS.ValueType.Formula ? '' : words(cell)
    if (/^TOTAL/i.test(name)) continue
    // Строка с формулой вместо названия — это итог, который сломался.
    if (name !== '' && cell.type !== ExcelJS.ValueType.Error) named.push({ row, name })
    else if (cell.type !== ExcelJS.ValueType.Formula && cell.type !== ExcelJS.ValueType.Error) unnamed.push(row)
  }
  const end = named.at(-1)?.row ?? 2

  const rows = named.map(({ row, name }): SheetRow => {
    for (const column of undated) {
      for (const cell of [sheet.getCell(row, column), sheet.getCell(row, column + 1)]) {
        if (typeof plain(cell) === 'number' && plain(cell) !== 0) report(cell, 'число в колонке, над которой нет даты')
      }
    }
    const read = ({ date, column }: (typeof days)[number]): [string, SheetDay] => [
      date,
      { in: number(sheet.getCell(row, column)) ?? 0, out: number(sheet.getCell(row, column + 1)) ?? 0, balance: number(sheet.getCell(row, column + 2)) },
    ]
    return { row, name, opening: number(sheet.getCell(row, 2)) ?? 0, days: new Map(days.map(read)) }
  })

  // Пустой текст в результате и непосчитанная формула выглядят одинаково. Непосчитанный файл выдаёт то, что результатов нет вообще.
  if (empty && !calculated) report(empty, 'формулы без готовых результатов, откройте файл в Excel и сохраните')

  const notes: string[] = []
  for (const row of unnamed) {
    for (const { date, column } of days) {
      const cells = [0, 1, 2].map((shift) => sheet.getCell(row, column + shift)).filter((cell) => own(cell) && cell.type !== ExcelJS.ValueType.Formula)
      const typed = cells.find((cell) => typeof cell.value === 'number')
      if (row < end && typed) report(typed, 'число в строке без названия')
      if (cells.some((cell) => typeof cell.value !== 'number' && words(cell) !== '')) {
        notes.push(`${title}, ${date}: ${cells.map(words).filter(Boolean).join(' ')}`)
      }
    }
  }
  return { file, title, kind, dates: days.map((day) => day.date), rows, notes }
}

/** Объединённые ячейки повторяют значение первой: берём его один раз. */
const own = (cell: ExcelJS.Cell) => !cell.isMerged || cell.master === cell

/** Значение или готовый результат формулы. undefined — у формулы пустой результат или его нет. Поле value теряет результат 0. */
const plain = (cell: ExcelJS.Cell): unknown => (cell.type === ExcelJS.ValueType.Formula ? cell.result : cell.value)

const words = (cell: ExcelJS.Cell): string => {
  const value = plain(cell)
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    if ('richText' in value) return (value as ExcelJS.CellRichTextValue).richText.map((part) => part.text).join('').trim()
    if ('error' in value) return String(value.error)
    if ('text' in value) return String(value.text).trim()
  }
  return String(value).trim()
}
