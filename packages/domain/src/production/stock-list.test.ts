import { describe, expect, it } from 'vitest'
import type { ProductState } from './product.ts'
import { stockItem, type StockItem, stockList } from './stock-list.ts'

const DATE = '2026-03-31'
const base = { id: 'a', kind: 'raw', line: null, name: 'BIJI A', unit: 'kg', kgPerPack: null, size: null, isPpPack: false, sortOrder: 0, status: 'active' } as unknown as ProductState
const marks = { firstEntry: '2026-01-05', lastEntry: '2026-03-30', firstCount: '2026-01-01', lastCount: '2026-03-01' }
const use = (out: string, outOther = '0') => ({ out, outOther })
const item = (closing: string, used: { out: string; outOther: string }[] = [], change: Partial<ProductState> = {}, dates: Partial<typeof marks> | null = {}): StockItem =>
  stockItem({ ...base, ...change }, closing, used, dates === null ? undefined : ({ ...marks, ...dates }), DATE)

describe('позиция на складе', () => {
  it('20 кг при расходе 300 за 30 дней — два дня; возврат на переплавку расходом в производство не считается', () => {
    expect(item('20', [use('200'), use('150', '50')])).toMatchObject({ perDay: '10', coverDays: 2, kg: '20', lastMove: '2026-03-30', lastCount: '2026-03-01', historyFrom: null })
    expect(item('5', [use('300')]).coverDays).toBe(0)
    expect(item('1', [use('1')]).perDay).toBe('0.033')
  })
  it('без расхода и при минусе дней нет; у остальных разделов расход не показан', () => {
    expect(item('20')).toMatchObject({ perDay: '0', coverDays: null })
    expect(item('-5', [use('300')])).toMatchObject({ perDay: '10', coverDays: null })
    expect(item('20', [use('300')], { kind: 'finished' })).toMatchObject({ perDay: null, coverDays: null })
    expect(item('20', [use('300')], { status: 'hidden' })).toMatchObject({ perDay: null, coverDays: null })
  })
  it('упаковки: количество своё, килограммы отдельно', () => {
    expect(item('4', [], { kind: 'finished', unit: 'pack', kgPerPack: '2.5' })).toMatchObject({ closing: '4', kg: '10' })
  })
  it('учёт короче 30 дней — видно, с какого дня; начальный остаток действует со следующего дня', () => {
    expect(item('20', [use('9')], {}, { firstEntry: '2026-03-10', firstCount: '2026-03-09' as string }).historyFrom).toBe('2026-03-10')
    expect(item('20', [use('9')], {}, { firstEntry: '2026-03-10', firstCount: '2026-03-01' }).historyFrom).toBeNull()
    expect(item('20', [use('9')], {}, { firstEntry: '2026-03-10', firstCount: '2026-03-02' }).historyFrom).toBe('2026-03-03')
  })
})

describe('отбор', () => {
  const names = (items: StockItem[], filter: Parameters<typeof stockList>[1]) => stockList(items, filter).map(({ product }) => product.name)
  it('меньше 7 дней: 69,9 кг входит, 70 нет; минус входит всегда, ноль без расхода — нет', () => {
    const used = [use('300')]
    const items = [item('70', used, { name: '70' }), item('69.9', used, { name: '69.9' }), item('-1', [], { name: 'MINUS' }), item('0', [], { name: 'NOL' }), item('0', used, { name: 'HABIS' }), item('-1', used, { name: 'JADI', kind: 'finished' })]
    // По запасу: минус, закончилось, меньше семи.
    expect(names(items, { show: 'low' })).toEqual(['MINUS', 'HABIS', '69.9'])
    expect(names(items, { show: 'zero' })).toEqual(['NOL', 'HABIS'])
  })
  it('без движения 60 дней: граница, начальный остаток, неизвестная давность, ноль', () => {
    const on = (name: string, lastEntry: string | null, firstCount: string | null = '2025-12-31', closing = '5') => item(closing, [], { name }, { lastEntry, firstEntry: lastEntry, firstCount } as Partial<typeof marks>)
    const items = [on('59', '2026-01-31'), on('60', '2026-01-30'), on('LAMA', '2026-01-02'), on('AWAL', null, '2026-01-30'), on('BARU', null, '2026-01-31'), on('NOL', '2026-01-02', null, '0'), item('5', [], { name: 'TAK TAHU' }, null)]
    // Самые давние первыми.
    expect(names(items, { show: 'idle' })).toEqual(['LAMA', '60', 'AWAL'])
  })
  it('скрытая позиция видна только с остатком', () => {
    expect(names([item('0', [], { status: 'hidden', name: 'A' }), item('3', [], { status: 'hidden', name: 'B' })], {})).toEqual(['B'])
    expect(names([item('0', [], { status: 'hidden', name: 'A' })], { show: 'zero' })).toEqual([])
  })
  it('раздел: готовая продукция вместе с Pop Ice, размеры на продажу без L и PP', () => {
    const size = (name: string, mark: 'L' | 'PP' | null) => item('1', [], { name, kind: 'lem', size: { width: '10', length: '20', thickness: null, mark } as unknown as ProductState['size'] })
    const items = [item('1', [], { name: 'JADI', kind: 'finished', line: 'flexible' }), item('1', [], { name: 'ES', kind: 'finished', line: 'pop_ice' }), size('10X20', null), size('10X20 L', 'L'), size('10X20 PP', 'PP')]
    expect(names(items, { part: 'finished' })).toEqual(['JADI', 'ES'])
    expect(names(items, { part: 'pop_ice' })).toEqual(['ES'])
    expect(names(items, { part: 'lem' })).toEqual(['10X20', '10X20 L', '10X20 PP'])
    expect(names(items, { part: 'lem_sale' })).toEqual(['10X20'])
    const raw = [item('1', [], { name: 'BIJI' }), item('1', [], { name: 'PPF', line: 'pp' }), ...items]
    expect([names(raw, { part: 'raw' }), names(raw, { part: 'pp_raw' })]).toEqual([['BIJI', 'PPF'], ['PPF']])
  })
  it('поиск по названию и коду, сортировка', () => {
    const size = item('1', [], { id: 'b', name: '10X20', kind: 'lem', size: { width: '10', length: '20', thickness: null, mark: null } as unknown as ProductState['size'] })
    const items = [size, item('4', [use('300')], { name: 'ZAT', id: 'z' }), item('9', [], { name: 'ABU' })]
    expect(names(items, { q: '10 х 20' })).toEqual(['10X20'])
    expect(names(items, { q: '10' })).toEqual(['10X20'])
    expect(names(items, { q: '%' })).toEqual([])
    expect(names(items, { sort: 'name' })).toEqual(['10X20', 'ABU', 'ZAT'])
    expect(names(items, { sort: 'balance' })).toEqual(['ABU', 'ZAT', '10X20'])
    expect(names(items, { sort: 'cover' })).toEqual(['ZAT', '10X20', 'ABU'])
    expect(names(items, { sort: 'form', show: 'low' })).toEqual(['ZAT'])
  })
})
