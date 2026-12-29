import { describe, expect, it } from 'vitest'
import { buildPlan } from './build-plan.ts'
import { formatReport } from './report.ts'
import { ImportProblem, type Sheet, type SheetKind } from './sheets.ts'

type Move = [income: number, outcome: number, balance?: number | null]
/** Лист с выдуманными данными в килограммах. Остаток, если не указан, считается сам. */
function sheet(kind: SheetKind, from: string, rows: [name: string, opening: number | null, ...moves: Move[]][], days = Math.max(1, ...rows.map((row) => row.length - 2))): Sheet {
  const dates = Array.from({ length: days }, (_, day) => new Date(Date.parse(from) + day * 86_400_000).toISOString().slice(0, 10))
  const cents = (value: number) => Math.round(value * 100)
  return {
    file: 'x.xlsx', title: from.slice(0, 7), kind, dates, notes: [], rounded: [], restored: [],
    rows: rows.map(([name, opening, ...moves], index) => {
      let balance = opening ?? 0
      return {
        row: index + 3, name, opening: opening === null ? null : cents(opening),
        days: new Map(dates.map((date, day) => {
          const [income, outcome, typed] = moves[day] ?? [0, 0]
          balance = typed ?? balance + income - outcome
          return [date, { in: cents(income), out: cents(outcome), balance: typed === null ? null : cents(balance) }]
        })),
      }
    }),
  }
}
const plan = (...sheets: Sheet[]) => {
  let id = 0
  const result = buildPlan(sheets, () => `id${++id}`)
  const name = (productId: string) => result.products.find((product) => product.id === productId)!.name
  return {
    ...result,
    named: <T extends { productId: string }>(list: T[]) => list.map(({ productId, ...rest }) => ({ name: name(productId), ...rest })),
    product: (wanted: string) => result.products.find((product) => product.name === wanted),
  }
}
const problem = (...sheets: Sheet[]) => {
  try {
    plan(...sheets)
  } catch (error) {
    expect(error).toBeInstanceOf(ImportProblem)
    return (error as Error).message
  }
  throw new Error('Перенос не остановился')
}

it('движение становится записями, последний день — последний с движением в любом файле', () => {
  const result = plan(sheet('jenis', '2026-01-01', [['BS', 0, [5, 0], [0, 2.5], [0, 0], [0, 0]]]), sheet('lem', '2026-01-01', [['10X20', 0, [0, 0], [0, 0], [1, 0], [0, 0]]]))
  expect(result.named(result.entries)).toEqual([
    { name: '10X20', date: '2026-01-03', in: '1', out: '0', inIsAuto: false },
    { name: 'BS', date: '2026-01-01', in: '5', out: '0', inIsAuto: false },
    { name: 'BS', date: '2026-01-02', in: '0', out: '2.5', inIsAuto: false },
  ])
  expect(result.lastDate).toBe('2026-01-03')
  expect(result.counts).toEqual([])
})

it('файлы без движения не переносятся', () => expect(problem(sheet('jenis', '2026-01-01', [['BS', 5]]))).toContain('нет движения'))

describe('одна дата на двух листах', () => {
  const june = (moves: Move[]) => sheet('jenis', '2026-06-28', [['BS', 10, ...moves]], 3)
  const july = (moves: Move[], opening = 11) => sheet('jenis', '2026-06-29', [['BS', opening, ...moves]], 3)
  it('берётся лист, где есть движение; начальный остаток относится к дню перед ним', () => {
    const result = plan(june([[1, 0]]), july([[2, 0], [0, 0], [3, 0]], 50))
    expect(result.named(result.entries).map(({ date, in: income }) => [date, income])).toEqual([['2026-06-28', '1'], ['2026-06-29', '2'], ['2026-07-01', '3']])
    expect(result.named(result.counts).map(({ date, qty }) => [date, qty])).toEqual([['2026-06-27', '10'], ['2026-06-28', '50']])
  })
  it('движение только на раннем листе: остаток нового листа — уже после этих дней', () => {
    const result = plan(june([[1, 0], [2, 0], [3, 0]]), july([[0, 0], [0, 0], [4, 0]], 16))
    expect(result.entries.map((entry) => entry.in)).toEqual(['1', '2', '3', '4'])
    expect(result.counts).toHaveLength(1)
  })
  it('одинаковое движение считается один раз, разное останавливает', () => {
    expect(plan(june([[1, 0], [2, 0]]), july([[2, 0]])).entries).toHaveLength(2)
    expect(problem(june([[1, 0], [2, 0]]), july([[3, 0]]))).toMatch(/2026-06-29.*2026-06.*2026-06/s)
  })
})

describe('названия', () => {
  it('описки исправлены, одинаковые строки сложены, всё есть в отчёте', () => {
    const result = plan(
      sheet('jenis', '2026-01-01', [['pop ice  bal 12 HTAM', 0, [1, 0]]]),
      sheet('lem', '2026-01-01', [['10х20X0,8', 0, [1, 0]], ['12X27X0.8', 0, [2, 0]], ['35X37 L', 1, [1, 0]], ['35X37  L', 2, [2, 1]]]),
    )
    expect(result.products.map((product) => product.name)).toEqual(['10X20X0.8', '12X28X0.8', '35X37 L', 'POP ICE BAL 12 HITAM'])
    expect(result.named(result.entries).find((entry) => entry.name === '35X37 L')).toMatchObject({ in: '3', out: '1' })
    expect(result.named(result.counts)).toEqual([{ name: '35X37 L', date: '2025-12-31', qty: '3', note: 'Excel: SALDO AWAL' }])
    const text = formatReport(result.report)
    expect(text).toContain('12X27X0.8 → 12X28X0.8')
    expect(text).toMatch(/35X37 L.*строки 5, 6/)
  })
  it('незнакомая позиция и непонятный размер названы вместе с листом и строкой', () => {
    const message = problem(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0]], ['EMBER', 0], ['GELAS', 0]]), sheet('lem', '2026-01-01', [['BESAR', 0]]))
    for (const part of ['2026-01!A4', 'EMBER', '2026-01!A5', 'GELAS', '2026-01!A3', 'BESAR']) expect(message).toContain(part)
  })
})

describe('остатки', () => {
  it('ручная правка внутри листа становится пересчётом, разница до 0,05 — нет', () => {
    const result = plan(sheet('jenis', '2026-01-01', [['BONGGOLAN', 0, [10, 0, 10.05], [5, 0, 40], [1, 0]], ['BS', 0, [10, 0, 10.06]]]))
    expect(result.named(result.counts)).toEqual([{ name: 'BONGGOLAN', date: '2026-01-02', qty: '40', note: 'Excel: SALDO' }, { name: 'BS', date: '2026-01-01', qty: '10.06', note: 'Excel: SALDO' }])
    expect(formatReport(result.report)).toMatch(/BONGGOLAN.*2026-01-02.*40.*15/)
  })
  it('начальный остаток следующего месяца отличается: пересчёт за день до него', () => {
    const result = plan(sheet('jenis', '2026-01-31', [['BS', 0, [10, 0]]]), sheet('jenis', '2026-02-01', [['BS', 12, [1, 0]]]))
    expect(result.named(result.counts)).toEqual([{ name: 'BS', date: '2026-01-31', qty: '12', note: 'Excel: SALDO AWAL' }])
    expect(result.expected.balances).toEqual(new Map([['id1', '13']]))
  })
  it('новая позиция с остатком на следующем листе', () => {
    const result = plan(sheet('jenis', '2026-01-31', [['BS', 0, [1, 0]]]), sheet('jenis', '2026-02-01', [['BS', 1, [1, 0]], ['PE PACK', 7]]))
    expect(result.named(result.counts)).toEqual([{ name: 'PE PACK', date: '2026-01-31', qty: '7', note: 'Excel: SALDO AWAL' }])
  })
  it('пустая ячейка остатка не сравнивается', () => {
    const result = plan(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0, null]]]))
    expect(result.counts).toEqual([])
    expect(result.expected.balances.size).toBe(0)
    expect(formatReport(result.report)).toMatch(/нет остатка.*BS: по расчёту 1/s)
  })
  it('правка остатка после последнего дня не переносится, но видна в отчёте', () => {
    const result = plan(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0], [0, 0, 9]]]))
    expect(result.counts).toEqual([])
    expect(formatReport(result.report)).toMatch(/после последнего дня.*BS.*2026-01-02/is)
  })
  it('позиция с остатком пропала — останов, без остатка — нет', () => {
    const february = sheet('jenis', '2026-02-01', [['BS', 1, [1, 0]]])
    expect(problem(sheet('jenis', '2026-01-31', [['BS', 0, [1, 0]], ['PE PACK', 7]]), february)).toMatch(/PE PACK.*7/)
    expect(plan(sheet('jenis', '2026-01-31', [['BS', 0, [1, 0]], ['PE PACK', 7, [0, 7]]]), february).product('PE PACK')!.status).toBe('active')
  })
})

describe('PP PACK', () => {
  const lem = sheet('lem', '2026-01-01', [['10X20 L', 0, [3, 0], [4, 0]], ['9X20 L', 0, [2, 0]], ['10X20', 0, [50, 0]]])
  it('приход равен сумме размеров L — считается автоматическим, остальные дни в отчёте', () => {
    const result = plan(sheet('jenis', '2026-01-01', [['PP PACK', 0, [5, 0], [1, 0]]]), lem)
    expect(result.named(result.entries).filter((entry) => entry.name === 'PP PACK').map((entry) => entry.inIsAuto)).toEqual([true, false])
    expect(result.product('PP PACK')!.isPpPack).toBe(true)
    expect(formatReport(result.report)).toMatch(/2026-01-02.*1.*4/)
  })
})

it('виды, линии и вес взяты из таблицы, порядок как в форме', () => {
  const names = ['BS', 'POP ICE BAL 5', 'WARNA BESAR 5', 'PUTIH KILOAN 6', 'BIJI PPY']
  const result = plan(sheet('jenis', '2026-01-01', names.map((name) => [name, 0, [1, 0]])))
  expect(result.products.map(({ name, kind, line, unit, kgPerPack }) => [name, kind, line, unit, kgPerPack])).toEqual([
    ['BIJI PPY', 'raw', null, 'kg', null], ['PUTIH KILOAN 6', 'semi', 'warna', 'kg', null], ['WARNA BESAR 5', 'finished', 'warna', 'pack', '5.35'],
    ['POP ICE BAL 5', 'finished', 'pop_ice', 'pack', '4'], ['BS', 'waste', null, 'kg', null],
  ])
})

it('без движения и остатка — сразу скрыта; с остатком и PP PACK — нет', () => {
  const result = plan(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0]], ['PIGMENT V', 0], ['PE PACK', 3], ['PP PACK', 0]]))
  expect(result.products.filter((product) => product.status === 'hidden').map((product) => product.name)).toEqual(['PIGMENT V'])
})

it('два года подряд: второй файл продолжает первый, порядок файлов не важен', () => {
  const next = sheet('jenis', '2027-01-01', [['BS', 5, [1, 0]]])
  const result = plan(next, sheet('jenis', '2026-12-31', [['BS', 0, [5, 0]]]))
  expect(result.named(result.entries).map((entry) => entry.date)).toEqual(['2026-12-31', '2027-01-01'])
  expect(result.counts).toEqual([])
})

it('пропущенный день и месячные суммы видны в отчёте и в сверке', () => {
  const result = plan(sheet('jenis', '2026-01-30', [['BS', 0, [1, 0]]]), sheet('jenis', '2026-02-01', [['BS', 1, [2, 1]]]))
  expect(result.report.missing).toEqual([{ kind: 'jenis', date: '2026-01-31' }])
  expect(result.expected.months).toEqual([{ kind: 'jenis', month: '2026-01', in: '1', out: '0' }, { kind: 'jenis', month: '2026-02', in: '2', out: '1' }])
})

describe('пустой начальный остаток', () => {
  it('это не ноль: остаток продолжается, позиция названа в отчёте', () => {
    const january = sheet('jenis', '2027-01-01', [['BS', null, [0, 0, null], [2, 0, null]], ['PE PACK', 3, [0, 0], [0, 0]]])
    const result = plan(sheet('jenis', '2026-12-31', [['BS', 0, [10, 0, null]], ['PE PACK', 3]]), january)
    expect(result.named(result.counts)).toEqual([{ name: 'PE PACK', date: '2026-12-30', qty: '3', note: 'Excel: SALDO AWAL' }])
    expect(formatReport(result.report)).toMatch(/начальный остаток пустой.*BS.*10/is)
    expect(formatReport(result.report)).toMatch(/нет остатка.*BS: по расчёту 12/s)
  })
  it('при сложении строк пустое и число дают число', () => {
    const result = plan(sheet('jenis', '2026-01-01', [['BS', null, [1, 0]], ['BS', 4]]))
    expect(result.counts.map((count) => count.qty)).toEqual(['4'])
  })
})

describe('заранее подготовленный следующий месяц', () => {
  const december = sheet('jenis', '2026-12-29', [['BS', 0, [5, 0], [1, 0], [0, 0]], ['PE PACK', 7]])
  const january = sheet('jenis', '2027-01-01', [['BS', 0], ['PIGMENT V', 7]], 31)
  it('ничего не меняет: ни остатков, ни сверки, ни списка позиций', () => {
    const alone = plan(december)
    const result = plan(december, january)
    expect(result.named(result.counts)).toEqual(alone.named(alone.counts))
    expect([...result.expected.balances.values()]).toEqual([...alone.expected.balances.values()])
    expect(result.products.map((product) => product.name)).toEqual(['PE PACK', 'BS'])
  })
  it('в отчёте каждая позиция один раз', () => {
    const lines = formatReport(plan(december, january).report).split('\n')
    expect(lines.filter((line) => line.includes('BS,'))).toHaveLength(1)
  })
  it('месяц кончился движением, а в новом остатки пустые: склад не обнуляется', () => {
    const result = plan(sheet('jenis', '2026-12-31', [['BS', 0, [5, 0]]]), sheet('jenis', '2027-01-01', [['BS', null]], 31))
    expect(result.counts).toEqual([])
    expect([...result.expected.balances.values()]).toEqual(['5'])
  })
})

it('файлы кончаются в разные дни: предупреждение и оба периода', () => {
  const text = formatReport(plan(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0], [1, 0], [1, 0]]]), sheet('lem', '2026-01-01', [['10X20', 0, [1, 0], [0, 0], [0, 0]]])).report)
  expect(text).toMatch(/ВНИМАНИЕ.*разные дни/)
  expect(text).toContain('Jenis Barang: 2026-01-01 — 2026-01-03')
  expect(text).toContain('Mesin Lem: 2026-01-01 — 2026-01-01')
  expect(formatReport(plan(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0]]]), sheet('lem', '2026-01-01', [['10X20', 0, [1, 0]]])).report)).not.toContain('ВНИМАНИЕ')
})

it('дни двух листов перемешаны: перенос останавливается', () => {
  const june = sheet('jenis', '2026-06-28', [['BS', 10, [1, 0], [0, 0], [2, 0]]])
  const july = sheet('jenis', '2026-06-29', [['BS', 11, [3, 0], [0, 0], [4, 0]]])
  expect(problem(june, july)).toContain('перемешаны')
})

it('кириллица в названии Jenis Barang читается как латиница', () => {
  expect(plan(sheet('jenis', '2026-01-01', [['РР РАСК', 0, [1, 0]]])).products.map((product) => product.name)).toEqual(['PP PACK'])
})

it('пропущенные дни подряд показаны промежутком', () => {
  const text = formatReport(plan(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0]]]), sheet('jenis', '2026-01-05', [['BS', 1, [1, 0]]])).report)
  expect(text).toContain('2026-01-02 — 2026-01-04')
})

it('в ошибках и отчёте назван файл', () => {
  expect(problem(sheet('jenis', '2026-01-01', [['EMBER', 0]]))).toContain('x.xlsx')
  expect(problem(sheet('jenis', '2026-01-01', [['BS', 0, [1, 0]], ['PE PACK', 7]]), sheet('jenis', '2026-01-02', [['BS', 1, [1, 0]]]))).toContain('x.xlsx')
})

describe('рулоны PP', () => {
  it('размеры и сырьё — отдельные таблицы за одни и те же дни', () => {
    const result = plan(sheet('lem', '2026-01-01', [['10X20', 0, [1, 0]]]), sheet('roll', '2026-01-01', [['10х0,10', 5, [3, 1]]]), sheet('pp', '2026-01-01', [['BIJI PPF', 9, [0, 2]], ['BS PP BLOW', 0, [4, 0]]]))
    expect(result.named(result.entries).map(({ name, in: income, out }) => [name, income, out])).toEqual([['10X20', '1', '0'], ['10X0.10', '3', '1'], ['BIJI PPF', '0', '2'], ['BS PP BLOW', '4', '0']])
    expect(result.product('10X0.10')).toMatchObject({ kind: 'roll', line: null, size: { width: '10', thickness: '0.1' } })
    expect(result.product('BIJI PPF')).toMatchObject({ kind: 'raw', line: 'pp', unit: 'pack', kgPerPack: '25' })
    expect(result.expected.months.map(({ kind }) => kind)).toEqual(['lem', 'roll', 'pp'])
    expect(result.report.renamed).toEqual([{ from: '10Х0,10', to: '10X0.10' }])
  })
  it('остаток отходов вписан раз в месяц: начало следующего месяца становится пересчётом', () => {
    const result = plan(sheet('pp', '2026-01-31', [['BS PP BLOW', 50, [10, 0, null]], ['BS PP LEM', 0, [5, 0, null]]]), sheet('pp', '2026-02-01', [['BS PP BLOW', 7, [1, 0, null]], ['BS PP LEM', 0, [2, 0, null]]]))
    expect(result.named(result.counts).map(({ name, date, qty }) => [name, date, qty])).toEqual([['BS PP BLOW', '2026-01-30', '50'], ['BS PP BLOW', '2026-01-31', '7'], ['BS PP LEM', '2026-01-31', '0']])
    expect(result.report.blank).toEqual([{ name: 'BS PP BLOW', computed: '8' }, { name: 'BS PP LEM', computed: '2' }])
  })
  it('остаток на конец последнего месяца становится пересчётом, даже если дни после последнего движения пустые', () => {
    const december = sheet('pp', '2026-12-30', [['BS PP BLOW', 50, [8, 0, null], [0, 0, null]]])
    const withTotal = { ...december, rows: [{ ...december.rows[0]!, closing: 1800 }] }
    for (const next of [[], [sheet('pp', '2027-01-01', [['BS PP BLOW', 18, [0, 0, null]]])]]) {
      const result = plan(withTotal, ...next)
      expect(result.named(result.counts)).toContainEqual({ name: 'BS PP BLOW', date: '2026-12-30', qty: '18', note: 'Excel: TOTAL' })
      expect([...result.expected.balances.values()]).toEqual(['18'])
      expect(result.report.blank).toEqual([])
      expect(result.report.ignored).toEqual([])
    }
  })
  it('колонку прошлого месяца можно пропустить, только если движение есть на его листе', () => {
    const july = sheet('roll', '2026-07-31', [['10X0.3', 5, [3, 1]]])
    const august = (income: number): Sheet => ({
      ...sheet('roll', '2026-08-01', [['10X0.3', 7, [1, 0]]]), leftovers: [{ cell: 'x.xlsx: AGUSTUS!F1', date: '2026-07-31', moves: [{ name: '10X0.3', in: income, out: 100 }] }],
    })
    expect(plan(july, august(300)).report.leftovers).toEqual(['x.xlsx: AGUSTUS!F1: 2026-07-31'])
    expect(problem(july, august(400))).toContain('AGUSTUS!F1')
  })
  it('лист пересчёта не мешает переносу и назван в отчёте', () => {
    const result = plan(sheet('lem', '2026-01-01', [['10X20', 0, [1, 0]]]), { ...sheet('lem', '2026-01-01', []), title: 'SO', dates: [], countSheet: 4 })
    expect(formatReport(result.report)).toContain('лист пересчёта x.xlsx: SO не перенесён, чисел на нём: 4')
  })
  it('незнакомое сырьё и размер останавливают', () => {
    expect(problem(sheet('pp', '2026-01-01', [['EMBER', 0, [1, 0]]]))).toContain('незнакомая позиция «EMBER»')
    expect(problem(sheet('roll', '2026-01-01', [['10X20', 0, [1, 0]]]))).toContain('непонятный размер «10X20»')
  })
})
