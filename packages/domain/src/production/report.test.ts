import { describe, expect, it } from 'vitest'
import { parseRoll, parseSize } from './size.ts'
import { checkPeriod, type ItemPeriod, periodTotals, shareOf, stockDays, sumEntries } from './report.ts'

describe('остаток по дням', () => {
  it('остаток каждого дня продолжает предыдущий, дней без событий нет', () => {
    expect(stockDays('10', [{ date: '2026-03-02', in: '5.5', out: '0' }, { date: '2026-03-04', in: '0', out: '3' }], [])).toEqual([
      { date: '2026-03-02', in: '5.5', out: '0', expected: '15.5', count: null, difference: null, closing: '15.5' },
      { date: '2026-03-04', in: '0', out: '3', expected: '12.5', count: null, difference: null, closing: '12.5' },
    ])
  })
  it('пересчёт заменяет остаток и показывает, сколько получалось по расчёту', () => {
    const days = stockDays('10', [{ date: '2026-03-02', in: '5', out: '0' }, { date: '2026-03-03', in: '1', out: '0' }], [
      { date: '2026-03-02', qty: '12' }, { date: '2026-03-05', qty: '20' },
    ])
    expect(days.map((day) => [day.date, day.expected, day.count, day.difference, day.closing])).toEqual([
      ['2026-03-02', '15', '12', '-3', '12'], ['2026-03-03', '13', null, null, '13'], ['2026-03-05', '13', '20', '7', '20'],
    ])
  })
})

it('сумма записей: другой расход делится по причинам', () => {
  const entry = { in: '0', returned: '0', out: '0', outOther: '0', outReason: null }
  expect(sumEntries([
    { ...entry, in: '0.1', returned: '0.1' }, { ...entry, in: '0.2', out: '5', outOther: '2', outReason: 'remelt' }, { ...entry, out: '3', outOther: '1', outReason: 'remelt' },
  ])).toEqual({ in: '0.3', returned: '0.1', out: '8', outOther: { longsong: '0', remelt: '3', defect: '0', sablon: '0', other: '0' } })
})

const none = { longsong: '0', remelt: '0', defect: '0', sablon: '0', other: '0' }
type Kind = ItemPeriod['product']['kind']
const row = (id: string, kind: Kind, change: Partial<Omit<ItemPeriod, 'product'>> = {}, product: Partial<ItemPeriod['product']> = {}): ItemPeriod => ({
  product: { id, kind, line: null, unit: 'kg', kgPerPack: null, isPpPack: false, size: null, ...product },
  in: '0', returned: '0', out: '0', outOther: none, closing: '0', ...change,
})
const size = (name: string, change: Partial<Omit<ItemPeriod, 'product'>>) => row(name, 'lem', change, { size: parseSize(name) })

describe('итоги периода', () => {
  const totals = periodTotals([
    row('biji', 'raw', { in: '100', returned: '10', out: '60', outOther: { ...none, remelt: '5' } }),
    row('pp', 'raw', { in: '40', out: '30' }, { isPpPack: true }),
    row('roll', 'semi', { in: '50', out: '45', outOther: { ...none, defect: '5' } }, { line: 'flexible' }),
    row('bungkus', 'finished', { in: '12', returned: '2', out: '8', outOther: { ...none, longsong: '1' } }, { line: 'flexible', unit: 'pack', kgPerPack: '2.5' }),
    row('bs', 'waste', { in: '7', out: '3' }),
    size('10X20', { in: '200', returned: '20', out: '150', outOther: { ...none, longsong: '50' }, closing: '30' }),
    size('10X25', { in: '1', closing: '5' }),
    size('10X20X0.8 L', { in: '40', out: '40', closing: '2.5' }),
    size('10X30 PP', { in: '6', out: '6' }),
    row('idle', 'finished'),
  ])
  const ids = (key: keyof typeof totals.tables) => Object.fromEntries(totals.tables[key].items.map((item) => [item.productId, [item.qty, item.kg]]))

  it('производство — приход без возврата, вместе с PP PACK и отходами', () => {
    expect(ids('production')).toEqual({ pp: ['40', '40'], roll: ['50', '50'], bungkus: ['10', '25'], bs: ['7', '7'] })
    expect(totals.tables.production.kg).toBe('122')
  })
  it('расход в производство — сырьё и заготовки без другого расхода', () => {
    expect(ids('usage')).toEqual({ biji: ['55', '55'], pp: ['30', '30'], roll: ['40', '40'] })
  })
  it('закупка — сырьё без PP PACK', () => expect(ids('purchase')).toEqual({ biji: ['90', '90'] }))
  it('продажи и отгрузка отходов', () => {
    expect(ids('sales')).toEqual({ bungkus: ['7', '17.5'] })
    expect(ids('waste_shipped')).toEqual({ bs: ['3', '3'] })
  })
  it('возвраты и другой расход по всем позициям, причины в кг', () => {
    expect(ids('returned')).toEqual({ biji: ['10', '10'], bungkus: ['2', '5'], '10X20': ['20', '20'] })
    expect(ids('out_other')).toEqual({ biji: ['5', '5'], roll: ['5', '5'], bungkus: ['1', '2.5'], '10X20': ['50', '50'] })
    expect(totals.reasons).toEqual([{ reason: 'longsong', kg: '52.5' }, { reason: 'remelt', kg: '5' }, { reason: 'defect', kg: '5' }])
  })
  it('потери по линиям: взято заготовок, получено готового', () => {
    expect(totals.processing).toEqual([{ line: 'flexible', taken: '40', produced: '25', loss: '15', percent: '37.5' }])
  })
  it('без взятых заготовок процент не считается', () => {
    const { processing } = periodTotals([row('a', 'finished', { in: '3' }, { line: 'warna' })])
    expect(processing).toEqual([{ line: 'warna', taken: '0', produced: '3', loss: '-3', percent: null }])
  })
  it('Mesin Lem: расход размеров L и PP — перемещение внутри фабрики, а не продажа', () => {
    expect(totals.lem).toEqual({ produced: '227', sold: '100', toPpPack: '40', longsongPp: '6', outOther: '50', closing: '37.5' })
  })
  it('остатки по кодам размеров, по возрастанию ширины', () => {
    expect(totals.sizeCodes).toEqual([{ code: '103', closing: '35' }, { code: '108', closing: '2.5' }])
    const codes = periodTotals([size('12X20', { closing: '1' }), size('9X20', { closing: '1' }), size('9X30', { closing: '0' }), size('9.5X30', { closing: '2' })]).sizeCodes
    expect(codes.map((item) => item.code)).toEqual(['93', '9.53', '123'])
  })
})

it('период не заходит в будущее', () => {
  expect(() => checkPeriod('2026-03-01', '2026-03-10', '2026-03-10')).not.toThrow()
  expect(() => checkPeriod('2026-03-01', '2026-03-11', '2026-03-10')).toThrow('DATE_IN_FUTURE')
})

describe('остатки по всем кодам', () => {
  const totals = periodTotals([
    size('10X20', { closing: '5' }), size('10X25', { closing: '-5' }), size('10X20X0.8 L', { closing: '2.5' }), size('9X20 PP', {}), row('biji', 'raw', { closing: '4' }),
  ])
  it('код с нулевой суммой есть только в полном списке, несуществующих кодов нет', () => {
    expect(totals.allSizeCodes).toEqual([{ code: '93', closing: '0' }, { code: '103', closing: '0' }, { code: '108', closing: '2.5' }])
    expect(totals.sizeCodes).toEqual([{ code: '108', closing: '2.5' }])
  })
})

it('доля: один знак, без итога доли нет', () => {
  expect(shareOf('400', '1000')).toBe('40')
  expect(shareOf('1', '3')).toBe('33.3')
  expect(shareOf('0', '10')).toBe('0')
  expect(shareOf('0', '0')).toBeNull()
})

describe('рулоны PP', () => {
  const roll = (name: string, change: Partial<Omit<ItemPeriod, 'product'>>) => row(name, 'roll', change, { size: parseRoll(name) })
  const totals = periodTotals([
    roll('10X0.3', { in: '100', returned: '10', out: '70', outOther: { ...none, sablon: '20' }, closing: '20' }),
    roll('12X0.3', { in: '5', closing: '5' }), roll('10X0.10', { out: '4', closing: '1.5' }), roll('9X0.4', {}),
    row('ppf', 'raw', { in: '40', out: '30', closing: '12' }, { line: 'pp', unit: 'pack', kgPerPack: '25' }),
    row('naso', 'raw', {}, { line: 'pp' }), row('blow', 'waste', { in: '8', out: '6', closing: '2' }, { line: 'pp' }),
    row('bs', 'waste', { in: '7', out: '3' }),
  ])
  it('по кодам толщины: произведено без возврата, на машину без другого расхода; пустых строк нет', () => {
    expect(totals.roll).toEqual({
      produced: '95', used: '54', outOther: '20', closing: '26.5',
      codes: [
        { code: 'R3', produced: '95', used: '50', outOther: '20', closing: '25' }, { code: 'R10', produced: '0', used: '4', outOther: '0', closing: '1.5' },
      ],
      items: [{ productId: 'ppf', in: '40', out: '30', closing: '12' }, { productId: 'blow', in: '8', out: '6', closing: '2' }],
    })
  })
  it('в таблицы Jenis Barang и в коды Mesin Lem не попадают', () => {
    const ids = (key: keyof typeof totals.tables) => totals.tables[key].items.map((item) => item.productId)
    expect([ids('production'), ids('usage'), ids('purchase'), ids('waste_shipped')]).toEqual([['bs'], [], [], ['bs']])
    expect([totals.allSizeCodes, totals.processing]).toEqual([[], []])
  })
})
