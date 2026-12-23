import { expect, it } from 'vitest'
import { type FakeSheet, makeWorkbook } from '../../../test/excel/make-workbook.ts'
import { ImportProblem } from '../../application/production/import/sheets.ts'
import { readWorkbook } from './read-workbook.ts'

const november: FakeSheet = {
  title: 'NOVEMBER ', from: '2026-11-01', days: 2,
  rows: [['BIJI PPY', 10, [5, null], [null, 2.5]], ['BS', null, null, [1, 0]]],
}
const read = async (changes: Partial<FakeSheet> = {}) => readWorkbook(await makeWorkbook([{ ...november, ...changes }]))
const problem = async (changes: Partial<FakeSheet>) => {
  const error = await read(changes).then(() => null, (reason: unknown) => reason)
  expect(error).toBeInstanceOf(ImportProblem)
  return (error as Error).message
}

it('читает даты, приход, расход и остаток в сотых долях', async () => {
  expect(await read()).toEqual([
    {
      file: 'book.xlsx', title: 'NOVEMBER', kind: 'jenis', dates: ['2026-11-01', '2026-11-02'], notes: [], rounded: [],
      rows: [
        { row: 3, name: 'BIJI PPY', opening: 1000, days: new Map([['2026-11-01', { in: 500, out: 0, balance: 1500 }], ['2026-11-02', { in: 0, out: 250, balance: 1250 }]]) },
        { row: 4, name: 'BS', opening: null, days: new Map([['2026-11-01', { in: 0, out: 0, balance: 0 }], ['2026-11-02', { in: 100, out: 0, balance: 100 }]]) },
      ],
    },
  ])
})

it('вид листа определяется по A1', async () => {
  expect((await read({ a1: 'UKURAN M.LEM', rows: [['10X20', 1]] }))[0]!.kind).toBe('lem')
  expect(await problem({ a1: 'LAPORAN' })).toContain('NOVEMBER!A1')
})

it('TOTAL и #REF! пропущены, позиции под TOTAL прочитаны', async () => {
  const rows: FakeSheet['rows'] = [['BS', 1], ['TOTAL', 1, [9, 9]], ['POP ICE BAL 5', 2], ['Total', 2], [{ formula: 'A9:U9', result: { error: '#REF!' } }, null]]
  expect((await read({ rows }))[0]!.rows.map((row) => row.name)).toEqual(['BS', 'POP ICE BAL 5'])
})

it('колонки без даты и боковая таблица не читаются', async () => {
  const [sheet] = await read({ cells: { I1: 'LAP', J1: 'SELISIH', I3: 99, J3: 'x', L3: '103', M3: 5 } })
  expect(sheet!.dates).toHaveLength(2)
  expect(sheet!.rows[0]!.days.size).toBe(2)
})

it('пустой подготовленный день без даты не мешает, а с числом останавливает', async () => {
  const header = { I2: 'MASUK', J2: 'KELUAR', K2: 'SALDO' }
  await expect(read({ cells: header })).resolves.toHaveLength(1)
  expect(await problem({ cells: { ...header, J3: 4 } })).toContain('NOVEMBER!J3')
})

it('заметка под таблицей: день и весь текст', async () => {
  const [sheet] = await read({ cells: { F9: 'retur', G9: 25, C10: '  ' } })
  expect(sheet!.notes).toEqual(['book.xlsx: NOVEMBER, 2026-11-02: retur 25'])
})

it.each([
  ['C3', 'abc'], ['D4', -3], ['C3', { formula: 'A1', result: { error: '#VALUE!' } }],
  ['B3', 'x'], ['D3', new Date('2026-01-05')], ['E4', -1],
])('%s = %o останавливает чтение с адресом ячейки', async (address, value) => {
  expect(await problem({ cells: { [address]: value } })).toContain(`NOVEMBER!${address}`)
})

it('файл с непосчитанными формулами останавливает чтение, одна пустая формула — это пустая ячейка', async () => {
  const empty = { formula: 'Z1' }
  expect(await problem({ cells: { E3: empty, H3: empty, E4: empty, H4: empty } })).toContain('NOVEMBER!E3')
  const [sheet] = await read({ cells: { B3: empty, E3: empty } })
  expect(sheet!.rows[0]).toMatchObject({ opening: null })
  expect(sheet!.rows[0]!.days.get('2026-11-01')).toEqual({ in: 500, out: 0, balance: null })
  expect(await problem({ cells: { C3: empty } })).toContain('NOVEMBER!C3')
})

it('число в строке без названия не теряется молча', async () => {
  expect(await problem({ rows: [['BS', 1], [null, null, [7, null]], ['BONGGOLAN', 1]] })).toContain('NOVEMBER!C4')
})

it('название формулой: текст читается, число под таблицей без названия и без заметки останавливает', async () => {
  const [sheet] = await read({ cells: { A4: { formula: 'OKT!A4', result: 'PE PACK' } } })
  expect(sheet!.rows.map((row) => row.name)).toEqual(['BIJI PPY', 'PE PACK'])
  expect(await problem({ cells: { C7: 5 } })).toContain('NOVEMBER!C7')
  expect(await problem({ cells: { B7: 5 } })).toContain('NOVEMBER!B7')
  expect(await problem({ cells: { A4: { formula: 'A9', result: '#REF!' } , F4: 1 } })).toContain('NOVEMBER!F4')
})

it('день внутри таблицы потерял дату и заголовок', async () => {
  const cells = { F1: null, F2: null, G2: null, H2: null, I1: new Date('2026-11-03'), I2: 'MASUK', J2: 'KELUAR', K2: 'SALDO' }
  expect(await problem({ cells: { ...cells, G3: 4 } })).toContain('NOVEMBER!G3')
})

it('нет слова SALDO над остатком', async () => expect(await problem({ cells: { E2: 'x' } })).toContain('NOVEMBER!E2'))

it('заметки из строки TOTAL, колонки B и примечаний к ячейкам', async () => {
  const [sheet] = await read({ rows: [['BS', 1, [1, null]], ['TOTAL', 1, [1, null]]], cells: { F4: 'cek', B8: 'stok lama', C3: { note: 'retur toko', value: 1 } } })
  const notes = sheet!.notes.join('\n')
  for (const part of ['2026-11-02: cek', 'stok lama', 'NOVEMBER!C3: retur toko']) expect(notes).toContain(part)
})

it('больше двух знаков после запятой: округлено и названо', async () => {
  const [sheet] = await read({ cells: { C3: 1.236 } })
  expect(sheet!.rows[0]!.days.get('2026-11-01')!.in).toBe(124)
  expect(sheet!.rounded).toEqual(['book.xlsx: NOVEMBER!C3: 1.236'])
})

it('даты не по порядку или с чужим годом', async () => {
  expect(await problem({ cells: { F1: new Date('2026-11-01') } })).toContain('NOVEMBER!F1')
  expect(await problem({ cells: { F1: new Date('2027-11-02') } })).toContain('NOVEMBER!F1')
})

it('все ошибки файла названы сразу', async () => {
  const message = await problem({ cells: { C3: 'abc', D4: -3 } })
  expect(message).toContain('NOVEMBER!C3')
  expect(message).toContain('NOVEMBER!D4')
})
