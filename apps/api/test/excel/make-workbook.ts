import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'

export interface FakeSheet {
  title: string
  a1?: string
  /** Дата первого дня и число дней подряд. */
  from: string
  days: number
  /** Название, начальный остаток, дальше [приход, расход] по дням. Остаток пишется формулой с готовым результатом. */
  rows: [name: unknown, opening: number | null, ...days: ([number | null, number | null] | null)[]][]
  /** Правки поверх готового листа, например { D5: 'abc' }. */
  cells?: Record<string, unknown>
}

/** Лист JENIS PP: дни строками. Значения — по буквам колонок. */
export interface FakeMaterials {
  title: string
  opening: Record<string, unknown>
  days: [date: string | null, cells?: Record<string, unknown>][]
  /** Строка TOTAL: остатки на конец месяца. */
  total?: Record<string, unknown>
  /** Правки поверх готового листа. */
  cells?: Record<string, unknown>
}
const heads: Record<string, string> = {
  A1: 'TANGGAL', B1: 'BIJI PPF', F1: 'PIGMENT NASO', J1: 'BS PE PACK', K1: 'TALI PLASTIK', N1: 'LONGSONG PP', O1: 'BIJI PE CAMPUR', P1: 'TANGGAL', Q1: 'BS PP',
  B2: 'SALDO AWAL', C2: 'MASUK', D2: 'KELUAR', E2: 'SALDO', F2: 'SALDO AWAL', G2: 'MASUK', H2: 'KELUAR', I2: 'SALDO', K2: 'MASUK', L2: 'KELUAR', M2: 'SALDO',
  Q2: 'BLOW', R2: 'LEM', S2: 'LONGSONG PP', T2: 'SABLON', U2: 'BONGGOLAN', V2: 'KELUAR BS', A3: 'SALDO AWAL',
}

/** Собирает файл с тем же устройством, что у фабрики. Все данные выдуманы. */
export async function makeWorkbook(sheets: FakeSheet[], materials: FakeMaterials[] = []): Promise<string> {
  const book = new ExcelJS.Workbook()
  for (const { title, opening, days, total = {}, cells = {} } of materials) {
    const sheet = book.addWorksheet(title)
    /** Значение само по себе или вместе с видом ячейки и примечанием. */
    const put = (address: string, value: unknown) => {
      const cell = sheet.getCell(address)
      if (typeof value === 'object' && value !== null && ('numFmt' in value || 'note' in value)) Object.assign(cell, value)
      else cell.value = value as ExcelJS.CellValue
    }
    for (const [address, text] of Object.entries(heads)) put(address, text)
    for (const [column, value] of Object.entries(opening)) put(`${column}3`, value)
    for (const [index, [date, values = {}]] of days.entries()) {
      put(`A${4 + index}`, date === null ? '31 Jun' : new Date(date))
      for (const [column, value] of Object.entries(values)) put(`${column}${4 + index}`, value)
    }
    for (const [column, value] of Object.entries({ A: 'TOTAL', ...total })) put(`${column}${4 + days.length}`, value)
    for (const [address, value] of Object.entries(cells)) put(address, value)
  }
  for (const { title, a1 = 'JENIS BARANG', from, days, rows, cells = {} } of sheets) {
    const sheet = book.addWorksheet(title)
    sheet.getCell('A1').value = a1
    sheet.getCell('B1').value = 'SALDO AWAL'
    for (let day = 0; day < days; day++) {
      const column = 3 + day * 3
      sheet.getCell(1, column).value = new Date(Date.parse(from) + day * 86_400_000)
      sheet.mergeCells(1, column, 1, column + 2)
      for (const [index, text] of ['MASUK', 'KELUAR', 'SALDO'].entries()) sheet.getCell(2, column + index).value = text
    }
    for (const [index, [name, opening, ...moves]] of rows.entries()) {
      const row = 3 + index
      sheet.getCell(row, 1).value = name as ExcelJS.CellValue
      sheet.getCell(row, 2).value = opening
      let balance = opening ?? 0
      for (let day = 0; day < days; day++) {
        const column = 3 + day * 3
        const [income, outcome] = moves[day] ?? [null, null]
        balance += (income ?? 0) - (outcome ?? 0)
        sheet.getCell(row, column).value = income
        sheet.getCell(row, column + 1).value = outcome
        sheet.getCell(row, column + 2).value = { formula: 'B3+C3-D3', result: balance }
      }
    }
    for (const [address, value] of Object.entries(cells)) {
      const cell = sheet.getCell(address)
      if (cell.isMerged && Number(cell.row) === 1) sheet.unMergeCells(1, Number(cell.col), 1, Number(cell.col) + 2)
      const noted = value as { note?: string; value?: ExcelJS.CellValue } | null
      if (noted?.note) cell.note = noted.note
      cell.value = noted?.note ? noted.value! : (value as ExcelJS.CellValue)
    }
  }
  const path = join(await mkdtemp(join(tmpdir(), 'plastic-excel-')), 'book.xlsx')
  await book.xlsx.writeFile(path)
  return path
}
