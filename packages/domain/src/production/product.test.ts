import { describe, expect, it } from 'vitest'
import { compareProducts, partOf, Product, type ProductDetails } from './product.ts'

const pack: ProductDetails = { kind: 'finished', name: 'FLEXIBLE BUNGKUS 3.0', line: 'flexible', unit: 'pack', kgPerPack: '3' }
const lem: ProductDetails = { kind: 'lem', name: '10X32', line: null, unit: 'kg', kgPerPack: null }
const create = (details: Partial<ProductDetails> = {}, base = pack) =>
  Product.create('p1', { ...base, ...details }, { sortOrder: 5, createdBy: 'm1' })
const code = (value: string, field?: string) => expect.objectContaining({ code: value, ...(field ? { field } : {}) })

describe('создание', () => {
  it('новая позиция активна, пробелы в названии схлопнуты', () => {
    expect(create({ name: '  FLEXIBLE   BUNGKUS 3.0 ' }).state).toEqual({
      id: 'p1', ...pack, nameNormalized: 'FLEXIBLE BUNGKUS 3.0', size: null, isPpPack: false, sortOrder: 5, status: 'active', version: 1, createdBy: 'm1',
    })
  })
  it('сравнение названий без учёта регистра', () => {
    expect(create({ name: 'w Pack 1kg' }).state).toMatchObject({ name: 'w Pack 1kg', nameNormalized: 'W PACK 1KG' })
  })
  it('размер: каноническое имя и разобранные части', () => {
    expect(create({ name: '10х32 l' }, lem).state).toMatchObject({
      name: '10X32 L', nameNormalized: '10X32 L', size: { width: '10', height: '32', thickness: null, mark: 'L' },
    })
  })
  it('вес приводится к одной записи', () => expect(create({ kgPerPack: '5.350' }).state.kgPerPack).toBe('5.35'))

  it.each([
    [{ name: ' ' }, 'INVALID_PRODUCT_NAME', 'name'],
    [{ name: 'A'.repeat(81) }, 'INVALID_PRODUCT_NAME', 'name'],
    [{ kind: 'raw' }, 'INVALID_PRODUCT', 'line'],
    [{ kind: 'waste' }, 'INVALID_PRODUCT', 'line'],
    [{ kgPerPack: null }, 'INVALID_PRODUCT', 'kg_per_pack'],
    [{ kgPerPack: '0' }, 'INVALID_PRODUCT', 'kg_per_pack'],
    [{ kgPerPack: '0.001' }, 'INVALID_PRODUCT', 'kg_per_pack'],
    [{ kgPerPack: 'abc' }, 'INVALID_PRODUCT', 'kg_per_pack'],
    [{ kgPerPack: '1000' }, 'INVALID_PRODUCT', 'kg_per_pack'],
    [{ unit: 'kg' }, 'INVALID_PRODUCT', 'kg_per_pack'],
  ] as const)('не принимает %o', (bad, error, field) => {
    expect(() => create(bad as Partial<ProductDetails>)).toThrowError(code(error, field))
  })
  it.each([
    [{ name: 'BIG' }, 'INVALID_SIZE', 'name'],
    [{ line: 'warna' }, 'INVALID_PRODUCT', 'line'],
    [{ unit: 'pack', kgPerPack: '2' }, 'INVALID_PRODUCT', 'unit'],
  ] as const)('размер не принимает %o', (bad, error, field) => {
    expect(() => create(bad as Partial<ProductDetails>, lem)).toThrowError(code(error, field))
  })
})

describe('правка', () => {
  it('без записей меняется всё', () => {
    const product = create()
    product.edit({ kind: 'raw', line: null, unit: 'kg', kgPerPack: null, name: 'BIJI' }, false)
    expect(product.state).toMatchObject({ kind: 'raw', line: null, unit: 'kg', kgPerPack: null, name: 'BIJI' })
  })
  it.each([
    [{ kind: 'semi' }, 'kind'],
    [{ line: 'warna' }, 'line'],
    [{ line: null }, 'line'],
    [{ unit: 'kg', kgPerPack: null }, 'unit'],
    [{ kgPerPack: '3.5' }, 'kg_per_pack'],
  ] as const)('с записями нельзя %o', (change, field) => {
    expect(() => create().edit(change as Partial<ProductDetails>, true)).toThrowError(code('PRODUCT_HAS_ENTRIES', field))
  })
  it('с записями можно переименовать; прежние значения изменением не считаются', () => {
    const product = create()
    product.edit({ name: 'FLEXIBLE 3', kind: 'finished', line: 'flexible', unit: 'pack', kgPerPack: '3.00' }, true)
    expect(product.state).toMatchObject({ name: 'FLEXIBLE 3', kgPerPack: '3' })
  })
  it.each([['10X32 L', false], ['12X32', false], ['10X32X0.8', false], ['10X33', true]] as const)('размер с записями 10X32 → %s: %s', (name, allowed) => {
    const edit = () => create({}, lem).edit({ name }, true)
    if (allowed) expect(edit).not.toThrow()
    else expect(edit).toThrowError(code('PRODUCT_HAS_ENTRIES', 'name'))
  })
  it('после отказа позиция не изменилась', () => {
    const product = create()
    expect(() => product.edit({ name: 'X', kgPerPack: '9' }, true)).toThrow()
    expect(product.state.name).toBe(pack.name)
  })
})

describe('скрытие', () => {
  it('с остатком нельзя, даже с отрицательным', () => {
    expect(() => create().hide('0.1')).toThrowError(code('PRODUCT_HAS_BALANCE'))
    expect(() => create().hide('-1')).toThrowError(code('PRODUCT_HAS_BALANCE'))
  })
  it('PP PACK скрыть нельзя: его приход считается сам', () => {
    const product = Product.create('p1', { ...pack, line: null }, { sortOrder: 1, createdBy: null, isPpPack: true })
    expect(() => product.hide('0')).toThrowError(code('PP_PACK_REQUIRED'))
    expect(product.state.status).toBe('active')
  })
  it('без остатка можно, и можно вернуть', () => {
    const product = create()
    product.hide('0.00')
    expect(product.state.status).toBe('hidden')
    product.show()
    expect(product.state.status).toBe('active')
  })
})

it('порядок формы: размеры, сырьё, заготовки, готовая продукция, отходы; внутри — свой порядок', () => {
  const make = (name: string, kind: ProductDetails['kind'], sortOrder: number) =>
    Product.create(name, { kind, name, line: null, unit: 'kg', kgPerPack: null }, { sortOrder, createdBy: null }).state
  const states = [make('BS', 'waste', 1), make('B', 'raw', 2), make('A', 'raw', 3), make('10X20', 'lem', 0), make('6X15', 'lem', 0), make('W', 'finished', 9), make('S', 'semi', 9)]
  expect(states.sort(compareProducts).map((state) => state.name)).toEqual(['6X15', '10X20', 'B', 'A', 'S', 'W', 'BS'])
})

it('Pop Ice идёт отдельным разделом после остальной готовой продукции', () => {
  const make = (name: string, line: ProductDetails['line'], sortOrder: number) =>
    Product.create(name, { kind: 'finished', name, line, unit: 'kg', kgPerPack: null }, { sortOrder, createdBy: null }).state
  const waste = Product.create('BS', { kind: 'waste', name: 'BS', line: null, unit: 'kg', kgPerPack: null }, { sortOrder: 0, createdBy: null }).state
  const states = [waste, make('POP ICE', 'pop_ice', 2), make('WARNA', 'warna', 1), make('NEW', 'warna', 3)]
  expect(states.sort(compareProducts).map((state) => state.name)).toEqual(['WARNA', 'NEW', 'POP ICE', 'BS'])
})

describe('рулоны PP', () => {
  const roll: ProductDetails = { kind: 'roll', name: '10х0,3', line: null, unit: 'kg', kgPerPack: null }
  it('размер из названия', () => {
    expect(create({}, roll).state).toMatchObject({ name: '10X0.3', size: { width: '10', height: null, thickness: '0.3', mark: null } })
    expect(() => create({ name: '10X32' }, roll)).toThrowError(code('INVALID_SIZE', 'name'))
    expect(() => create({ line: 'pp' }, roll)).toThrowError(code('INVALID_PRODUCT', 'line'))
    expect(() => create({}, roll).edit({ name: '10X0.4' }, true)).toThrowError(code('PRODUCT_HAS_ENTRIES', 'name'))
  })
  it('линия pp бывает только у сырья и отходов', () => {
    for (const kind of ['raw', 'waste'] as const) expect(create({ kind, line: 'pp' }).state.line).toBe('pp')
    for (const kind of ['semi', 'finished'] as const) expect(() => create({ kind, line: 'pp' })).toThrowError(code('INVALID_PRODUCT', 'line'))
  })
  it('стоят после Jenis Barang: рулоны, сырьё, отходы', () => {
    const make = (name: string, kind: ProductDetails['kind'], line: ProductDetails['line']) => create({ name, kind, line, unit: 'kg', kgPerPack: null }).state
    const states = [make('BS PP', 'waste', 'pp'), make('PPF', 'raw', 'pp'), make('9X0.4', 'roll', null), make('BS', 'waste', null), make('BIJI', 'raw', null), make('9X20', 'lem', null)]
    expect(states.sort(compareProducts).map((state) => [state.name, partOf(state)])).toEqual([
      ['9X20', 'lem'], ['BIJI', 'jenis'], ['BS', 'jenis'], ['9X0.4', 'roll'], ['PPF', 'roll'], ['BS PP', 'roll'],
    ])
  })
})
