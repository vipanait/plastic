import type { ReportDays } from '@plastic/contracts'
import ExcelJS from 'exceljs'
import { expect, it } from 'vitest'
import { product, totals } from '../../../test/reports.ts'
import { buildWorkbook } from './build-workbook.ts'
import type { ExportData } from './load-export.ts'

const biji = product('=1+1 BIJI')
const pack = product('BUNGKUS', { kind: 'finished', line: 'flexible', unit: 'pack', kg_per_pack: '2.5' })
const ppf = product('PPF', { line: 'pp', unit: 'pack', kg_per_pack: '25' })
const old = product('OLD', { status: 'hidden' })
const days = (from: string, to: string, products: ReportDays['products'] = []): ReportDays => ({ from, to, products })
const table = (id: string, qty: string, kg: string) => ({ items: [{ product_id: id, qty, kg }], kg })
const data: ExportData = {
  from: '2025-12-31', to: '2026-01-02',
  months: [
    {
      month: '2025-12', from: '2025-12-31', to: '2025-12-31',
      parts: {
        lem: days('2025-12-31', '2025-12-31'), roll: days('2025-12-31', '2025-12-31'),
        jenis: days('2025-12-31', '2025-12-31', [{ ...biji, opening: '10', days: [{ date: '2025-12-31', in: '5.25', out: '0', closing: '15.25' }] }]),
      },
    },
    {
      month: '2026-01', from: '2026-01-01', to: '2026-01-02',
      parts: {
        lem: days('2026-01-01', '2026-01-02'),
        jenis: days('2026-01-01', '2026-01-02', [
          { ...biji, opening: '15.25', days: [{ date: '2026-01-02', in: '0', out: '5', closing: '12' }] }, { ...old, opening: '3', days: [] },
        ]),
        roll: days('2026-01-01', '2026-01-02', [{ ...ppf, opening: '4', days: [] }]),
      },
    },
  ],
  totals: totals({
    from: '2025-12-31', to: '2026-01-02', products: [biji, pack, ppf], reasons: [{ reason: 'remelt', kg: '2' }],
    tables: { ...totals().tables, usage: table(biji.id, '5', '5'), sales: table(pack.id, '4', '10'), out_other: table(biji.id, '2', '2') },
    processing: [{ line: 'flexible', taken: '40', produced: '30', loss: '10', percent: '25' }], size_codes: [{ code: '103', closing: '45.5' }],
    lem: { produced: '50.5', sold: '20', to_pp_pack: '25', longsong_pp: '6', out_other: '10', closing: '45.5' },
    roll: {
      produced: '9', used: '6.5', out_other: '1', closing: '1.5', codes: [{ code: 'R10', produced: '9', used: '6.5', out_other: '1', closing: '1.5' }],
      items: [{ product_id: ppf.id, in: '8', out: '2', closing: '6' }],
    },
    counts: [
      { product_id: biji.id, date: '2025-12-31', expected: null, qty: '10', difference: null, note: null },
      { product_id: biji.id, date: '2026-01-02', expected: '10.25', qty: '12', difference: '1.75', note: '=Gudang' },
    ],
  }),
}
const open = async () => {
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(await buildWorkbook(data))
  return book
}
const values = (sheet: ExcelJS.Worksheet) => {
  const rows: unknown[][] = []
  sheet.eachRow((row) => { rows.push((row.values as unknown[]).slice(1)) })
  return rows
}

it('листы по месяцам, затем итоги и исправления', async () => {
  expect((await open()).worksheets.map((sheet) => sheet.name)).toEqual([
    'Jenis Barang 2025-12', 'Jenis Barang 2026-01', 'Mesin Lem 2025-12', 'Mesin Lem 2026-01', 'Roll PP 2026-01', 'Total', 'Koreksi',
  ])
})

it('лист месяца: только дни периода, остаток переносится через дни без движения', async () => {
  const sheet = (await open()).getWorksheet('Jenis Barang 2026-01')!
  expect(['A1', 'B1', 'C1', 'F1'].map((cell) => sheet.getCell(cell).value)).toEqual(['JENIS BARANG', 'SALDO AWAL', new Date('2026-01-01'), new Date('2026-01-02')])
  expect(sheet.getCell('I1').value).toBeNull()
  expect(sheet.getCell('E1').master.address).toBe('C1')
  expect(['C2', 'D2', 'E2', 'H2'].map((cell) => sheet.getCell(cell).value)).toEqual(['MASUK', 'KELUAR', 'SALDO', 'SALDO'])
  expect(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((column) => sheet.getCell(`${column}3`).value)).toEqual(['=1+1 BIJI', 15.25, null, null, 15.25, null, 5, 12])
  expect([sheet.getCell('B3').numFmt, sheet.getCell('H3').numFmt]).toEqual(['#,##0.##', '#,##0'])
  expect(['A', 'B', 'E', 'H'].map((column) => sheet.getCell(`${column}4`).value)).toEqual(['OLD', 3, 3, 3])
})

it('названия и примечания остаются текстом, формул нет', async () => {
  const book = await open()
  expect(book.getWorksheet('Jenis Barang 2026-01')!.getCell('A3').type).toBe(ExcelJS.ValueType.String)
  const kinds = new Set<number>()
  for (const sheet of book.worksheets) sheet.eachRow((row) => row.eachCell((cell) => { kinds.add(cell.type) }))
  expect(kinds.has(ExcelJS.ValueType.Formula)).toBe(false)
})

it('итоги: количество, единица и килограммы', async () => {
  const rows = values((await open()).getWorksheet('Total')!)
  const from = (title: string) => rows.findIndex((row) => row[0] === title)
  expect(rows[0]).toEqual(['PERIODE', new Date('2025-12-31'), new Date('2026-01-02')])
  expect(rows.slice(from('PENJUALAN'), from('PENJUALAN') + 3)).toEqual([['PENJUALAN', 'JUMLAH', 'SATUAN', 'KG'], ['BUNGKUS', 4, 'Kemasan', 10], ['TOTAL', undefined, undefined, 10]])
  expect(rows).toContainEqual(['Flexible', 40, 30, 10, 25])
  expect(rows).toContainEqual(['103', 45.5])
  expect(rows).toContainEqual(['Dipindahkan ke PP PACK', 25])
  expect(rows).toContainEqual(['Longsong PP, di dalam pabrik', 6])
})

it('исправления: у начального остатка нет расчёта и разницы', async () => {
  const sheet = (await open()).getWorksheet('Koreksi')!
  expect(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((column) => sheet.getCell(`${column}2`).value)).toEqual([new Date('2025-12-31'), '=1+1 BIJI', 'Kg', null, 10, null, null])
  expect(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((column) => sheet.getCell(`${column}3`).value)).toEqual([new Date('2026-01-02'), '=1+1 BIJI', 'Kg', 10.25, 12, 1.75, '=Gudang'])
})

it('рулоны: свой лист и строки в итогах', async () => {
  const book = await open()
  expect(['A1', 'A3', 'B3'].map((cell) => book.getWorksheet('Roll PP 2026-01')!.getCell(cell).value)).toEqual(['UKURAN ROLL', 'PPF', 4])
  const rows = values(book.getWorksheet('Total')!)
  const start = rows.findIndex(([title]) => title === 'ROLL PP')
  expect(rows.slice(start, start + 3)).toEqual([
    ['ROLL PP', 'Dihasilkan, KG', 'Ke mesin lem, KG', 'Keluar lainnya, KG', 'Saldo, KG'], ['R10', 9, 6.5, 1, 1.5], ['TOTAL', 9, 6.5, 1, 1.5],
  ])
  expect(rows).toContainEqual(['PPF', 8, 2, 6, 'Kemasan'])
})
