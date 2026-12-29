import { basename } from 'node:path'
import { parseQuantity, parseRoll } from '@plastic/domain'
import ExcelJS from 'exceljs'
import { latin } from '../../application/production/import/jenis-barang.ts'
import { ImportProblem, place, type Sheet, type SheetDay, type SheetKind, type SheetRow } from '../../application/production/import/sheets.ts'

const titles: Readonly<Record<string, SheetKind>> = { 'JENIS BARANG': 'jenis', 'UKURAN M.LEM': 'lem', 'UKURAN ROLL': 'roll' }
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
  const at = (cell: ExcelJS.Cell) => `${place({ file, title })}!${cell.address}`
  const report = (cell: ExcelJS.Cell, problem: string) => void problems.push(`${at(cell)}: ${problem}`)
  const heading = words(sheet.getCell('A1')).toUpperCase()
  if (heading === 'TANGGAL' && words(sheet.getCell('B1')).toUpperCase() === 'BIJI PPF') return readMaterials(sheet, file, problems)
  // У листа рулонов заголовок бывает стёрт: тогда его выдаёт размер в первой строке.
  const kind = titles[heading] ?? (heading === '' && isRoll(words(sheet.getCell('A3'))) ? 'roll' : undefined)
  if (!kind) {
    report(sheet.getCell('A1'), 'ожидается JENIS BARANG, UKURAN M.LEM или UKURAN ROLL')
    return null
  }

  const days: { date: string; column: number }[] = []
  const old: typeof days = []
  /** Подготовленные колонки MASUK и KELUAR без даты. */
  const undated = new Set<number>()
  for (let column = 2; column <= sheet.columnCount; column++) {
    const cell = sheet.getCell(1, column)
    const value = own(cell) ? plain(cell) : null
    if (value instanceof Date) {
      const date = value.toISOString().slice(0, 10)
      const previous = days.at(-1)?.date
      // На листах рулонов после последнего дня остаются колонки прежнего месяца. Их движение сверяется с его листом.
      if (kind === 'roll' && previous && date.slice(0, 7) < previous.slice(0, 7)) {
        old.push({ date, column })
        continue
      }
      // Пропущенный день бывает, а скачок назад или на месяцы вперёд — ошибка в дате.
      if (previous && (date <= previous || Date.parse(date) - Date.parse(previous) > 7 * DAY)) report(cell, `дата ${date} стоит после ${previous}`)
      if (words(sheet.getCell(2, column + 2)).toUpperCase() !== 'SALDO') report(sheet.getCell(2, column + 2), 'ожидается SALDO')
      days.push({ date, column })
    } else if (words(sheet.getCell(2, column)).toUpperCase() === 'MASUK') undated.add(column).add(column + 1)
  }
  if (days.length === 0) {
    if (/^(SO|STO(C?K)? OPNAME)\b/i.test(title)) return { file, title, kind, dates: [], rows: [], notes: [], rounded: [], restored: [], countSheet: countNumbers(sheet) }
    report(sheet.getCell('C1'), 'нет ни одной даты')
    return null
  }

  // Колонка между днями, которая не относится ни к одному дню: у дня стёрли дату.
  const covered = new Set(days.flatMap(({ column }) => [column, column + 1, column + 2]))
  // SALDO подготовленной группы без даты только повторяет прежний остаток.
  const idle = (column: number) => undated.has(column - 1) && undated.has(column - 2) && words(sheet.getCell(2, column)).toUpperCase() === 'SALDO'
  for (let column = days[0]!.column; column < days.at(-1)!.column; column++) if (!covered.has(column) && !idle(column)) undated.add(column)

  const rounded: string[] = []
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
    else {
      if (cell.type === ExcelJS.ValueType.Number && Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) rounded.push(`${at(cell)}: ${value}`)
      // «+ 0» убирает минус ноль.
      return Math.round(value * 100) + 0
    }
    return null
  }

  /** Приход и расход нельзя прочитать как ноль, если формула ничего не дала. */
  const move = (cell: ExcelJS.Cell): number => {
    if (cell.type === ExcelJS.ValueType.Formula && plain(cell) === undefined) report(cell, 'формула без результата, впишите число')
    return number(cell) ?? 0
  }

  const named: { row: number; name: string }[] = []
  /** Строки, которые не читаются как позиции. TOTAL и так считает система. */
  const other: { row: number; total: boolean }[] = []
  for (let row = 3; row <= sheet.rowCount; row++) {
    const cell = sheet.getCell(row, 1)
    const name = words(cell)
    const total = /^TOTAL/i.test(name)
    // «#REF!» вместо названия — сломанный итог.
    if (name === '' || total || name.startsWith('#')) other.push({ row, total })
    else named.push({ row, name })
  }
  const end = named.at(-1)?.row ?? 2

  const rows = named.map(({ row, name }): SheetRow => {
    for (const column of undated) {
      const cell = sheet.getCell(row, column)
      if (typeof plain(cell) === 'number' && plain(cell) !== 0) report(cell, 'число в колонке, над которой нет даты')
    }
    const read = ({ date, column }: (typeof days)[number]): [string, SheetDay] => [
      date,
      { in: move(sheet.getCell(row, column)), out: move(sheet.getCell(row, column + 1)), balance: number(sheet.getCell(row, column + 2)) },
    ]
    return { row, name, opening: number(sheet.getCell(row, 2)), days: new Map(days.map(read)) }
  })

  const leftovers = old.map(({ date, column }) => ({
    cell: at(sheet.getCell(1, column)), date,
    moves: named.map(({ row, name }) => ({ name, in: move(sheet.getCell(row, column)), out: move(sheet.getCell(row, column + 1)) })).filter((item) => item.in !== 0 || item.out !== 0),
  }))

  // Пустой текст в результате и непосчитанная формула выглядят одинаково. Непосчитанный файл выдаёт то, что результатов нет вообще.
  if (empty && !calculated) report(empty, 'формулы без готовых результатов, откройте файл в Excel и сохраните')

  const notes: string[] = []
  for (const { row, total } of other) {
    const blocks = [{ label: '', from: 2, size: 1 }, ...days.map(({ date, column }) => ({ label: `, ${date}`, from: column, size: 3 }))]
    for (const { label, from, size } of blocks) {
      const cells = Array.from({ length: size }, (_, shift) => sheet.getCell(row, from + shift)).filter((cell) => own(cell) && cell.type !== ExcelJS.ValueType.Formula)
      const typed = cells.find((cell) => typeof cell.value === 'number')
      const written = cells.some((cell) => typeof cell.value !== 'number' && words(cell) !== '')
      // Число рядом с текстом под таблицей — часть заметки. Без текста это, скорее всего, строка, у которой забыли название.
      if (typed && !total && (row < end || !written)) report(typed, 'число в строке без названия')
      else if (written) notes.push(`${place({ file, title })}${label}: ${cells.map(words).filter(Boolean).join(' ')}`)
    }
  }
  notes.push(...comments(sheet, at))
  return { file, title, kind, dates: days.map((day) => day.date), rows, notes, rounded, restored: [], ...(leftovers.length > 0 ? { leftovers } : {}) }
}

/** Примечания к ячейкам. */
function comments(sheet: ExcelJS.Worksheet, at: (cell: ExcelJS.Cell) => string): string[] {
  const found: string[] = []
  sheet.eachRow((row) => row.eachCell({ includeEmpty: true }, (cell) => {
    const note = own(cell) ? cell.note : undefined
    if (note) found.push(`${at(cell)}: ${(typeof note === 'string' ? note : (note.texts ?? []).map((part) => part.text).join('')).trim()}`)
  }))
  return found
}

function countNumbers(sheet: ExcelJS.Worksheet): number {
  let found = 0
  for (let row = 3; row <= sheet.rowCount; row++) if (!/^(TOTAL.*)?$/i.test(words(sheet.getCell(row, 1))) && typeof plain(sheet.getCell(row, 2)) === 'number') found++
  return found
}

const isRoll = (name: string): boolean => {
  try {
    return parseRoll(latin(name)).height === null
  } catch {
    return false
  }
}

/** Колонки листа JENIS PP. open — где остаток на начало месяца; без balance остаток вписан только на начало и конец месяца. */
const materials: readonly { name: string; open: string | null; in?: string; out?: string; balance?: string }[] = [
  { name: 'BIJI PPF', open: 'C', in: 'C', out: 'D', balance: 'E' }, { name: 'PIGMENT NASO', open: 'F', in: 'G', out: 'H', balance: 'I' },
  { name: 'TALI PLASTIK', open: 'K', in: 'K', out: 'L', balance: 'M' }, { name: 'BIJI PE CAMPUR', open: 'O', in: 'O' }, { name: 'LONGSONG PP', open: 'N', in: 'N' },
  // «Bs polos» лежит одной кучей: её остаток целиком стоит на первой из трёх позиций.
  { name: 'BS PP BLOW', open: 'Q', in: 'Q' }, { name: 'BS PP LEM', open: null, in: 'R' }, { name: 'BS PP LONGSONG', open: null, in: 'S' },
  { name: 'BS PP SABLON', open: 'T', in: 'T' }, { name: 'BS PP BONGGOLAN', open: 'U', in: 'U' }, { name: 'BS PE PACK', open: 'J', in: 'J' },
]
/** Заголовки, по которым видно, что колонки листа не сдвинулись. */
const materialHeads: Readonly<Record<string, string>> = {
  B1: 'BIJI PPF', F1: 'PIGMENT NASO', J1: 'BS PE PACK', K1: 'TALI PLASTIK', N1: 'LONGSONG PP', O1: 'BIJI PE CAMPUR', Q1: 'BS PP', C2: 'MASUK', D2: 'KELUAR', E2: 'SALDO', G2: 'MASUK', H2: 'KELUAR', I2: 'SALDO',
  K2: 'MASUK', L2: 'KELUAR', M2: 'SALDO', Q2: 'BLOW', R2: 'LEM', S2: 'LONGSONG PP', T2: 'SABLON', U2: 'BONGGOLAN',
}

/** Последняя колонка таблицы — W: в V и W вывоз BS, одной суммой на все отходы. */
const LAST_MATERIAL = 23

/** Лист сырья и отходов рулонов: дни строками, позиции колонками (PRD-15). */
function readMaterials(sheet: ExcelJS.Worksheet, file: string, problems: string[]): Sheet | null {
  const title = sheet.name.trim()
  const at = (cell: ExcelJS.Cell) => `${place({ file, title })}!${cell.address}`
  const report = (cell: ExcelJS.Cell, problem: string) => void problems.push(`${at(cell)}: ${problem}`)
  for (const [address, head] of Object.entries(materialHeads)) {
    if (words(sheet.getCell(address)).toUpperCase().replace(/\s+/g, ' ') !== head) report(sheet.getCell(address), `ожидается ${head}`)
  }
  if (words(sheet.getCell('A3')).toUpperCase() !== 'SALDO AWAL') report(sheet.getCell('A3'), 'ожидается SALDO AWAL')

  const first = plain(sheet.getCell('A4'))
  const year = first instanceof Date ? first.getUTCFullYear() : null
  const restored: string[] = []
  const rounded: string[] = []
  const number = (cell: ExcelJS.Cell): number | null => {
    let value = own(cell) ? plain(cell) : null
    if (cell.type === ExcelJS.ValueType.Formula && value === undefined) report(cell, 'формула без результата, впишите число')
    if (value === null || value === undefined) return null
    if (value instanceof Date) {
      // «17.6» Excel принял за 17 июня. А «5.75» он превращает в май 1975 года: такую дату в число не вернуть.
      if (value.getUTCFullYear() === year && /^d+[^a-z]+m+$/i.test(cell.numFmt ?? '')) {
        value = Number(`${value.getUTCDate()}.${value.getUTCMonth() + 1}`)
        restored.push(`${at(cell)}: дата ${words(cell)} → ${value as number}`)
      }
    } else if (typeof value === 'string') {
      const text = value.trim()
      if (text === '' || text === '-') return null
      try {
        value = Number(parseQuantity(text))
        restored.push(`${at(cell)}: текст «${text}» → ${value as number}`)
      } catch {
        // Ниже ячейка попадёт в ошибки.
      }
    }
    if (typeof value !== 'number') report(cell, `ожидается число, стоит «${words(cell)}»`)
    else if (Math.round(value * 100) < 0) report(cell, `отрицательное число ${value}`)
    else {
      if (cell.type === ExcelJS.ValueType.Number && Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) rounded.push(`${at(cell)}: ${value}`)
      return Math.round(value * 100) + 0
    }
    return null
  }

  const notes: string[] = []
  const days: { date: string; row: number }[] = []
  const moving = materials.flatMap((item) => [item.in, item.out].filter((column) => column !== undefined))
  let row = 4
  for (; row <= sheet.rowCount && !/^TOTAL/i.test(words(sheet.getCell(row, 1))); row++) {
    const cell = sheet.getCell(row, 1)
    const value = plain(cell)
    const previous = days.at(-1)?.date
    const date = value instanceof Date ? value.toISOString().slice(0, 10) : null
    if (date && (!previous || (date > previous && Date.parse(date) - Date.parse(previous) <= 7 * DAY))) days.push({ date, row })
    // Строка без даты, «31 Jun» или остаток прежнего месяца: без чисел её можно пропустить.
    else if (moving.some((column) => number(sheet.getCell(`${column}${row}`)))) report(cell, date ? `дата ${date} стоит после ${previous}` : 'числа в строке без даты')
  }
  if (days.length === 0) {
    report(sheet.getCell('A4'), 'нет ни одной даты')
    return null
  }
  for (const { date, row: line } of days) {
    const written = ['V', 'W'].map((column) => words(sheet.getCell(`${column}${line}`))).filter(Boolean)
    if (written.length > 0) notes.push(`${place({ file, title })}, ${date}, вывоз BS: ${written.join(' ')}`)
  }
  // Новую колонку перенос не знает: число в ней остановит его, текст станет заметкой.
  for (let line = 1; line <= Math.min(row, sheet.rowCount); line++) {
    for (let column = LAST_MATERIAL + 1; column <= sheet.columnCount; column++) {
      const cell = sheet.getCell(line, column)
      const value = own(cell) ? plain(cell) : null
      if (typeof value === 'number' || value instanceof Date) report(cell, 'число в колонке, которую перенос не знает')
      else if (own(cell) && words(cell) !== '') notes.push(`${at(cell)}: ${words(cell)}`)
    }
  }
  notes.push(...comments(sheet, at))
  const total = row <= sheet.rowCount ? row : null
  // Ниже TOTAL стоят заметки.
  for (row++; row <= sheet.rowCount; row++) {
    const written: string[] = []
    sheet.getRow(row).eachCell((cell) => { if (own(cell) && cell.type !== ExcelJS.ValueType.Formula && words(cell) !== '') written.push(words(cell)) })
    if (written.length > 0) notes.push(`${place({ file, title })}, строка ${row}: ${written.join(' ')}`)
  }

  /** Остаток на конец месяца стоит в строке TOTAL. Пока месяц не закончен, она пустая. */
  const closing = (column: string) => (total === null ? null : number(sheet.getCell(`${column}${total}`)))
  const rows = materials.map((item): SheetRow => ({
    ...(item.balance ? {} : { closing: item.open === null ? (closing('Q') === null ? null : 0) : closing(item.open) }),
    row: 3, name: item.name, opening: item.open === null ? 0 : number(sheet.getCell(`${item.open}3`)),
    days: new Map(days.map(({ date, row: line }): [string, SheetDay] => {
      const read = (column: string | undefined) => (column === undefined ? null : number(sheet.getCell(`${column}${line}`)))
      return [date, { in: read(item.in) ?? 0, out: read(item.out) ?? 0, balance: read(item.balance) }]
    })),
  }))
  return { file, title, kind: 'pp', dates: days.map(({ date }) => date), rows, notes, rounded, restored }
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
