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

/** Собирает файл с тем же устройством, что у фабрики. Все данные выдуманы. */
export async function makeWorkbook(sheets: FakeSheet[]): Promise<string> {
  const book = new ExcelJS.Workbook()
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
