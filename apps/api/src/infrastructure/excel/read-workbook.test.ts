import { describe, expect, it } from 'vitest'
import { type FakeMaterials, type FakeSheet, makeWorkbook } from '../../../test/excel/make-workbook.ts'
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
      file: 'book.xlsx', title: 'NOVEMBER', kind: 'jenis', dates: ['2026-11-01', '2026-11-02'], notes: [], rounded: [], restored: [],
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

it('подготовленный день без даты со своим SALDO не мешает и между днями, а движение в нём останавливает', async () => {
  const sheet: Partial<FakeSheet> = { days: 3, rows: [['BIJI PPY', 10]] }
  expect((await read({ ...sheet, cells: { F1: null } }))[0]!.dates).toEqual(['2026-11-01', '2026-11-03'])
  expect(await problem({ ...sheet, cells: { F1: null, G3: 4 } })).toContain('NOVEMBER!G3')
})

it('лист SO не переносится, но виден: сколько на нём чисел', async () => {
  const sheet: Partial<FakeSheet> = { days: 0, a1: 'UKURAN M.LEM', rows: [['10X20', 5], ['10X25', null], ['TOTAL', 5]] }
  expect((await read({ ...sheet, title: 'SO' }))[0]).toMatchObject({ dates: [], rows: [], countSheet: 1 })
  expect((await read({ ...sheet, title: 'STOCK OPNAME' }))[0]).toMatchObject({ countSheet: 1 })
  expect(await problem(sheet)).toContain('нет ни одной даты')
})

describe('файл рулонов', () => {
  const roll: Partial<FakeSheet> = { a1: 'UKURAN ROLL', rows: [['10X0.3', 5, [2, null]], ['TOTAL', 5], ['9X0,4', null, [1, null]]] }
  it('лист размеров; без заголовка его узнают по размеру', async () => {
    expect((await read(roll))[0]).toMatchObject({ kind: 'roll', rows: [{ name: '10X0.3', opening: 500 }, { name: '9X0,4', opening: null }] })
    expect((await read({ ...roll, a1: ' ' }))[0]!.kind).toBe('roll')
    expect(await problem({ a1: ' ' })).toContain('NOVEMBER!A1')
  })
  it('колонки прошлого месяца в конце отложены вместе с движением', async () => {
    const cells = { F1: new Date('2026-10-30'), F3: 7 }
    expect((await read({ ...roll, cells }))[0]).toMatchObject({ dates: ['2026-11-01'], leftovers: [{ date: '2026-10-30', moves: [{ name: '10X0.3', in: 700, out: 0 }] }] })
    expect(await problem({ cells })).toContain('стоит после')
  })

  const materials: FakeMaterials = {
    title: 'JENIS PP', opening: { C: 10, F: 3, J: 1, K: 4, N: 2, O: 6, Q: 50, T: 1, U: 8 },
    days: [['2026-12-01', { B: 10, C: 5, D: 2, E: 13, G: 1, H: 0.5, I: 3.5, L: 1, M: 3, O: 20, Q: 1.5, R: 2.5, S: 3.5, T: '-', U: '4,5' }], ['2026-12-02', { D: 1, E: 12, Q: { value: new Date('2026-06-17'), numFmt: 'd.m' }, V: -9, W: '2/12 keluar' }]],
  }
  const dayMonth = (date: string) => ({ value: new Date(date), numFmt: 'd.m' })
  const book = async (change: Partial<FakeMaterials> = {}) => readWorkbook(await makeWorkbook([], [{ ...materials, ...change }]))
  const failed = (change: Partial<FakeMaterials>) => book(change).then(() => 'прочитано', (error: Error) => error.message)

  it('лист сырья: колонки становятся позициями, остаток «bs polos» целиком на первой', async () => {
    const [sheet] = await book()
    expect(sheet).toMatchObject({ kind: 'pp', dates: ['2026-12-01', '2026-12-02'] })
    expect(sheet!.rows.map(({ name, opening, days }) => [name, opening, ...days.get('2026-12-01') ? Object.values(days.get('2026-12-01')!) : []])).toEqual([
      ['BIJI PPF', 1000, 500, 200, 1300], ['PIGMENT NASO', 300, 100, 50, 350], ['TALI PLASTIK', 400, 0, 100, 300], ['BIJI PE CAMPUR', 600, 2000, 0, null], ['LONGSONG PP', 200, 0, 0, null],
      ['BS PP BLOW', 5000, 150, 0, null], ['BS PP LEM', 0, 250, 0, null], ['BS PP LONGSONG', 0, 350, 0, null], ['BS PP SABLON', 100, 0, 0, null], ['BS PP BONGGOLAN', 800, 450, 0, null], ['BS PE PACK', 100, 0, 0, null],
    ])
  })
  it('число, ставшее датой, читается как «день.месяц»; все такие ячейки названы, вывоз — в заметках', async () => {
    const [sheet] = await book()
    expect(sheet!.rows.find((row) => row.name === 'BS PP BLOW')!.days.get('2026-12-02')!.in).toBe(1760)
    expect([...sheet!.restored].sort()).toEqual(['book.xlsx: JENIS PP!Q5: дата 2026-06-17 → 17.6', 'book.xlsx: JENIS PP!U4: текст «4,5» → 4.5'])
    expect(sheet!.notes).toEqual(['book.xlsx: JENIS PP, 2026-12-02, вывоз BS: -9 2/12 keluar'])
  })
  it('пустая строка прошлого месяца или без даты пропускается, с числом — останавливает', async () => {
    const days = materials.days
    expect((await book({ days: [...days, ['2026-07-30', { E: 12 }], [null]] }))[0]!.dates).toHaveLength(2)
    expect(await failed({ days: [...days, ['2026-07-30', { D: 1 }]] })).toContain('JENIS PP!A6')
    expect(await failed({ days: [...days, [null, { Q: 1 }]] })).toContain('JENIS PP!A6')
  })
  it('остаток на конец месяца из TOTAL; у кучи BS он на первой позиции, у остальных ноль', async () => {
    const closing = (sheet: Awaited<ReturnType<typeof book>>[number]) => Object.fromEntries(sheet.rows.filter((row) => 'closing' in row).map((row) => [row.name, row.closing]))
    expect(closing((await book({ total: { B: '9 SAK', N: 2, O: 26, Q: 12, T: 1, U: 3, J: 1 } }))[0]!)).toEqual({
      'BIJI PE CAMPUR': 2600, 'LONGSONG PP': 200, 'BS PP BLOW': 1200, 'BS PP LEM': 0, 'BS PP LONGSONG': 0, 'BS PP SABLON': 100, 'BS PP BONGGOLAN': 300, 'BS PE PACK': 100,
    })
    expect(new Set(Object.values(closing((await book())[0]!)))).toEqual(new Set([null]))
  })
  it.each([
    ['месяц и год из «5.75»', { value: new Date('1975-05-01'), numFmt: 'mmm-yy' }], ['месяц и год из «5.26»', { value: new Date('2026-05-01'), numFmt: 'mmm-yy' }],
    ['чужой год', dayMonth('2025-06-17')], ['число текстом, непонятное форме', '0,125'],
  ])('%s останавливает чтение', async (_, value) => {
    expect(await failed({ cells: { R5: value } })).toContain('JENIS PP!R5')
  })
  it('число текстом читается как в форме: 1.500 — полторы тысячи', async () => {
    expect((await book({ cells: { R5: '1.500' } }))[0]!.rows.find((row) => row.name === 'BS PP LEM')!.days.get('2026-12-02')!.in).toBe(150_000)
  })
  it('новая колонка: число останавливает, текст и примечания печатаются', async () => {
    expect(await failed({ cells: { X4: 7 } })).toContain('JENIS PP!X4')
    expect((await book({ cells: { X5: 'cek', D4: { value: 2, note: 'pinjam' } } }))[0]!.notes).toEqual(expect.arrayContaining(['book.xlsx: JENIS PP!X5: cek', 'book.xlsx: JENIS PP!D4: pinjam']))
  })
  it.each([['Q4', 'abc'], ['D4', -3], ['Q2', 'LEM'], ['A3', '']])('%s = %o останавливает чтение с адресом ячейки', async (address, value) => {
    expect(await failed({ cells: { [address]: value } })).toContain(`JENIS PP!${address}`)
  })
})
