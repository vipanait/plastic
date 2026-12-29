import type { ReportDays, TotalsReport } from '@plastic/contracts'
import { totalKeys } from '@plastic/domain'
import type { Workbook, Worksheet } from 'exceljs'
import id from '../../locales/id.json'
import { partNames } from '../../shared/sections.ts'
import type { ExportData } from './load-export.ts'
import { datesBetween } from './periods.ts'
import { rollKeys } from './roll-keys.ts'

type Cell = string | number | null
/** Целым числам дробный формат добавил бы лишний разделитель: «120,». */
const numberFormat = (value: number) => (Number.isInteger(value) ? '#,##0' : '#,##0.##')
const DATE = 'dd/mm/yyyy'
const day = (date: string) => new Date(`${date}T00:00:00Z`)

/** Собирает файл, похожий на прежние таблицы фабрики. Заголовки всегда на индонезийском, в ячейках готовые числа (PRD-9). */
export async function buildWorkbook(data: ExportData): Promise<ArrayBuffer> {
  // Библиотека большая, поэтому загружается, только когда нужна.
  const { default: ExcelJS } = await import('exceljs')
  const book: Workbook = new ExcelJS.Workbook()
  for (const [part, title] of [['jenis', 'JENIS BARANG'], ['lem', 'UKURAN M.LEM'], ['roll', 'UKURAN ROLL']] as const) {
    for (const { month, from, to, parts } of data.months) {
      // До начала учёта рулонов таблица пуста: лишних листов в файле не будет.
      if (part !== 'roll' || parts.roll.products.length > 0) addDays(book.addWorksheet(`${partNames[part]} ${month}`), title, from, to, parts[part])
    }
  }
  addTotals(book.addWorksheet('Total'), data.totals)
  addCounts(book.addWorksheet('Koreksi'), data.totals)
  return book.xlsx.writeBuffer() as Promise<ArrayBuffer>
}

/** Позиция, SALDO AWAL, затем MASUK, KELUAR и SALDO каждого дня. */
function addDays(sheet: Worksheet, title: string, from: string, to: string, report: ReportDays): void {
  const dates = datesBetween(from, to)
  sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: 2 }]
  sheet.addRow([title, 'SALDO AWAL', ...dates.flatMap((date) => [day(date), null, null])])
  sheet.addRow([null, null, ...dates.flatMap(() => ['MASUK', 'KELUAR', 'SALDO'])])
  dates.forEach((_, index) => {
    const column = 3 + index * 3
    sheet.mergeCells(1, column, 1, column + 2)
    sheet.getCell(1, column).numFmt = DATE
    sheet.getCell(1, column).alignment = { horizontal: 'center' }
  })
  for (const { name, opening, days } of report.products) {
    const known = new Map(days.map((item) => [item.date, item]))
    let balance = opening
    const cells = dates.flatMap((date): Cell[] => {
      const item = known.get(date)
      balance = item?.closing ?? balance
      return [filled(item?.in), filled(item?.out), Number(balance)]
    })
    sheet.addRow([name, Number(opening), ...cells])
  }
  for (const row of [1, 2]) sheet.getRow(row).font = { bold: true }
  sheet.getColumn(1).width = 30
  sheet.getColumn(2).width = 13
  for (let column = 2; column < 3 + dates.length * 3; column++) formatNumbers(sheet, column, 3)
}

/** Пустая ячейка вместо нуля, как в прежних таблицах. */
const filled = (value: string | undefined): number | null => (value === undefined || value === '0' ? null : Number(value))

function formatNumbers(sheet: Worksheet, column: number, fromRow: number): void {
  sheet.getColumn(column).eachCell((cell, row) => { if (row >= fromRow && typeof cell.value === 'number') cell.numFmt = numberFormat(cell.value) })
}

const unitTitle = (unit: 'kg' | 'pack') => (unit === 'pack' ? id.unit.pack : 'Kg')

function addTotals(sheet: Worksheet, report: TotalsReport): void {
  const products = new Map(report.products.map((product) => [product.id, product]))
  const block = (title: string, header: Cell[], rows: Cell[][]) => {
    sheet.addRow([title.toUpperCase(), ...header]).font = { bold: true }
    for (const row of rows) sheet.addRow(row)
    sheet.addRow([])
  }
  sheet.addRow(['PERIODE', day(report.from), day(report.to)]).font = { bold: true }
  for (const column of [2, 3]) sheet.getCell(1, column).numFmt = DATE
  sheet.addRow([])

  for (const key of totalKeys) {
    const { items, kg } = report.tables[key]
    const reasons = key === 'out_other' ? report.reasons.map((row): Cell[] => [`${id.dayForm.reason}: ${id.outReason[row.reason]}`, null, null, Number(row.kg)]) : []
    block(id.total[key], ['JUMLAH', 'SATUAN', 'KG'], [
      ...items.map((item): Cell[] => {
        const { name, unit } = products.get(item.product_id)!
        return [name, Number(item.qty), unitTitle(unit), Number(item.kg)]
      }),
      ...reasons, ['TOTAL', null, null, Number(kg)],
    ])
  }
  block(id.report.processing, [id.report.taken, id.report.produced, id.report.loss, '%'], report.processing.map((row): Cell[] =>
    [id.line[row.line], Number(row.taken), Number(row.produced), Number(row.loss), row.percent === null ? null : Number(row.percent)]))
  block('Mesin Lem', ['KG'], (['produced', 'sold', 'to_pp_pack', 'longsong_pp', 'out_other', 'closing'] as const).map((key): Cell[] => [id.lemTotal[key], Number(report.lem[key])]))
  const flow = (row: Pick<TotalsReport['roll'], (typeof rollKeys)[number]>) => rollKeys.map((key) => Number(row[key]))
  block('Roll PP', [...rollKeys.map((key) => `${id.rollTotal[key]}, KG`)], [...report.roll.codes.map((row): Cell[] => [row.code, ...flow(row)]), ['TOTAL', ...flow(report.roll)]])
  block(id.rollTotal.items, [id.dayForm.in, id.dayForm.out, id.dayForm.closing, 'SATUAN'], report.roll.items.map((item): Cell[] => {
    const { name, unit } = products.get(item.product_id)!
    return [name, Number(item.in), Number(item.out), Number(item.closing), unitTitle(unit)]
  }))
  block(id.report.sizeCodes, ['KG'], report.size_codes.map((row): Cell[] => [row.code, Number(row.closing)]))

  sheet.getColumn(1).width = 36
  for (const column of [2, 3, 4, 5]) {
    sheet.getColumn(column).width = 18
    formatNumbers(sheet, column, 3)
  }
}

/** Почему SALDO не всегда равно прежнему плюс приход минус расход. */
function addCounts(sheet: Worksheet, report: TotalsReport): void {
  const products = new Map(report.products.map((product) => [product.id, product]))
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  sheet.addRow([id.report.date, id.count.product, 'SATUAN', id.report.expected, id.count.actual, id.count.difference, id.count.note].map((title) => title.toUpperCase())).font = { bold: true }
  for (const { product_id, date, expected, qty, difference, note } of report.counts) {
    // У начального остатка расчёта нет.
    const { name, unit } = products.get(product_id)!
    const row = sheet.addRow([day(date), name, unitTitle(unit), expected === null ? null : Number(expected), Number(qty), difference === null ? null : Number(difference), note])
    row.getCell(1).numFmt = DATE
  }
  ;[12, 30, 12, 26, 20, 12, 40].forEach((width, index) => { sheet.getColumn(index + 1).width = width })
  for (const column of [4, 5, 6]) formatNumbers(sheet, column, 2)
}
