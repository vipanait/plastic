import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, insertRoll, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const DAY = '2026-03-10'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => DAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
async function get(path: string) {
  const response = await app.request(path, { headers: { authorization: `Bearer ${await token(boss)}` } })
  return { status: response.status, body: (await response.json()) as any }
}
const read = async (path: string) => {
  const { status, body } = await get(path)
  expect(status).toBe(200)
  return body
}

let ids: Record<'biji' | 'pp' | 'roll' | 'bungkus' | 'old' | 'size' | 'sizeL' | 'idle', string>
let bossId: string
beforeEach(async () => {
  await resetDb()
  bossId = await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  ids = {
    // Порядок добавления нарочно не совпадает с порядком формы.
    bungkus: await insertProduct({ name: 'BUNGKUS', kind: 'finished', line: 'flexible', unit: 'pack', kg_per_pack: 2.5, sort_order: 5 }),
    old: await insertProduct({ name: 'OLD', kind: 'waste', status: 'hidden', sort_order: 9 }),
    biji: await insertProduct({ name: 'BIJI', sort_order: 1 }),
    pp: await insertProduct({ name: 'PP PACK', is_pp_pack: true, sort_order: 2 }),
    roll: await insertProduct({ name: 'ROLL', kind: 'semi', line: 'flexible', sort_order: 3 }),
    idle: await insertProduct({ name: 'IDLE', sort_order: 8 }),
    size: await insertSize('10X20'),
    sizeL: await insertSize('9X20 L'),
  }
  await insertCount({ product_id: ids.biji, count_date: '2026-01-31', qty: 100, source: 'import' })
  await insertCount({ product_id: ids.size, count_date: '2026-01-31', qty: 50, source: 'import' })
  const entries: [keyof typeof ids, string, object][] = [
    ['biji', '2026-02-05', { qty_in: 40, qty_out: 10 }],
    ['biji', '2026-03-02', { qty_in: 20, qty_returned: 5, qty_out: 30, qty_out_other: 2, out_reason: 'remelt' }],
    ['biji', '2026-03-04', { qty_out: 8 }],
    ['roll', '2026-03-02', { qty_in: 60, qty_out: 40 }],
    ['bungkus', '2026-03-02', { qty_in: 12, qty_out: 4 }],
    ['old', '2026-03-03', { qty_in: 7, qty_out: 7 }],
    ['size', '2026-03-02', { qty_in: 25.5, qty_out: 30, qty_out_other: 10, out_reason: 'longsong' }],
    ['sizeL', '2026-03-04', { qty_in: 25, qty_out: 25 }],
    ['pp', '2026-03-04', { qty_in: 25, in_is_auto: true }],
  ]
  for (const [name, work_date, values] of entries) await insertEntry({ product_id: ids[name], work_date, ...values })
  await insertCount({ product_id: ids.biji, count_date: '2026-03-03', qty: 115, note: 'Gudang' })
  await insertCount({ product_id: ids.roll, count_date: '2026-03-04', qty: 21 })
  await admin`update app.stock_counts set status = 'cancelled' where product_id = ${ids.roll}`
  await admin`update app.work_days set updated_by = ${bossId} where work_date = '2026-03-02'`
})

describe('отчёт за день', () => {
  it('позиции с движением в порядке формы, остатки и переработка', async () => {
    const report = await read('/v1/reports/day?date=2026-03-02')
    expect(report).toMatchObject({ date: '2026-03-02', today: DAY, updated_by: 'Dewi', updated_at: expect.stringMatching(/Z$/) })
    expect(report.products.map((row: any) => [row.name, row.opening, row.in, row.out, row.closing])).toEqual([
      ['10X20', '50', '25.5', '30', '45.5'], ['BIJI', '130', '20', '30', '120'], ['ROLL', '0', '60', '40', '20'], ['BUNGKUS', '0', '12', '4', '8'],
    ])
    expect(report.products[1]).toEqual({
      id: ids.biji, kind: 'raw', line: null, name: 'BIJI', unit: 'kg', kg_per_pack: null, size_code: null, status: 'active',
      opening: '130', in: '20', returned: '5', out: '30', out_other: '2', out_reason: 'remelt', expected: '120', count: null, closing: '120',
    })
    expect(report.processing).toEqual([{ line: 'flexible', taken: '40', produced: '30', loss: '10', percent: '25' }])
  })
  it('пересчёт без движения тоже виден: сколько было по расчёту и сколько стало', async () => {
    const { products } = await read('/v1/reports/day?date=2026-03-03')
    expect(products.map((row: any) => [row.name, row.expected, row.count, row.closing])).toEqual([['BIJI', '120', '115', '115'], ['OLD', '0', null, '0']])
  })
  it('у начального остатка расчёта нет', async () => {
    const { products } = await read('/v1/reports/day?date=2026-01-31')
    expect(products.map((row: any) => [row.name, row.expected, row.count])).toEqual([['10X20', null, '50'], ['BIJI', null, '100']])
  })
  it('без даты — сегодня, пустой день — пустой отчёт', async () => {
    expect(await read('/v1/reports/day')).toEqual({ date: DAY, today: DAY, updated_at: null, updated_by: null, products: [], processing: [] })
  })
})

describe('рулоны PP', () => {
  const PERIOD = 'from=2026-03-01&to=2026-03-10'
  beforeEach(async () => {
    const roll = await insertRoll('10X0.10')
    const ppf = await insertProduct({ name: 'PPF', line: 'pp', unit: 'pack', kg_per_pack: 25 })
    await insertCount({ product_id: roll, count_date: '2026-02-28', qty: 10 })
    await insertEntry({ product_id: roll, work_date: '2026-03-02', qty_in: 50, qty_out: 30, qty_out_other: 5, out_reason: 'sablon' })
    await insertEntry({ product_id: ppf, work_date: '2026-03-02', qty_in: 8, qty_out: 2 })
  })
  it('итоги по кодам и сырьё отдельно от закупки', async () => {
    const report = await read(`/v1/reports/totals?${PERIOD}`)
    const flow = { produced: '50', used: '25', out_other: '5', closing: '30' }
    const ppf = report.products.find((row: any) => row.name === 'PPF')
    expect(report.roll).toEqual({ ...flow, codes: [{ code: 'R10', ...flow }], items: [{ product_id: ppf.id, in: '8', out: '2', closing: '6' }] })
    expect(report.products.find((row: any) => row.name === '10X0.10')).toMatchObject({ kind: 'roll', size_code: 'R10' })
    expect(report.tables.purchase.items.map((row: any) => row.product_id)).toEqual([ids.biji])
    expect(report.reasons).toContainEqual({ reason: 'sablon', kg: '5' })
  })
  it('сырьё с остатком, но без движения за период: в ответе есть и его название', async () => {
    const report = await read('/v1/reports/totals?from=2026-03-05&to=2026-03-10')
    expect(report.roll.items).toEqual([{ product_id: expect.any(String), in: '0', out: '0', closing: '6' }])
    expect(report.products.find((row: any) => row.id === report.roll.items[0].product_id)).toMatchObject({ name: 'PPF' })
  })
  it('своя таблица по дням, в Jenis Barang их нет', async () => {
    const names = async (section: string) => (await read(`/v1/reports/days?${PERIOD}&section=${section}`)).products.map((row: any) => row.name)
    expect(await names('roll')).toEqual(['10X0.10', 'PPF'])
    expect(await names('jenis')).not.toContain('PPF')
    expect(await names('lem')).toEqual(['9X20 L', '10X20'])
  })
})

describe('итоги', () => {
  it('формулы за месяц', async () => {
    const report = await read('/v1/reports/totals?from=2026-03-01&to=2026-03-10')
    const table = (key: string) => [Object.fromEntries(report.tables[key].items.map((row: any) => [report.products.find((p: any) => p.id === row.product_id).name, row.qty])), report.tables[key].kg]
    expect(table('production')).toEqual([{ 'PP PACK': '25', ROLL: '60', BUNGKUS: '12', OLD: '7' }, '122'])
    expect(table('usage')).toEqual([{ BIJI: '36', ROLL: '40' }, '76'])
    expect(table('purchase')).toEqual([{ BIJI: '15' }, '15'])
    expect(table('sales')).toEqual([{ BUNGKUS: '4' }, '10'])
    expect(table('waste_shipped')).toEqual([{ OLD: '7' }, '7'])
    expect(table('returned')).toEqual([{ BIJI: '5' }, '5'])
    expect(table('out_other')).toEqual([{ '10X20': '10', BIJI: '2' }, '12'])
    expect(report.reasons).toEqual([{ reason: 'longsong', kg: '10' }, { reason: 'remelt', kg: '2' }])
    expect(report.processing).toEqual([{ line: 'flexible', taken: '40', produced: '30', loss: '10', percent: '25' }])
    expect(report.lem).toEqual({ produced: '50.5', sold: '20', to_pp_pack: '25', longsong_pp: '0', out_other: '10', closing: '45.5' })
    expect(report.size_codes).toEqual([{ code: '103', closing: '45.5' }])
    expect(report.all_size_codes).toEqual([{ code: '93', closing: '0' }, { code: '103', closing: '45.5' }])
    expect(report.products.find((row: any) => row.id === ids.biji)).toMatchObject({ last_in: '2026-03-02', last_out: '2026-03-04', last_date: '2026-03-04' })
    expect(report.products.map((row: any) => row.name)).toEqual(['9X20 L', '10X20', 'BIJI', 'PP PACK', 'ROLL', 'BUNGKUS', 'OLD'])
    expect(report.counts).toEqual([{ product_id: ids.biji, date: '2026-03-03', expected: '120', qty: '115', difference: '-5', note: 'Gudang' }])
  })
  it('главные числа и ряды графиков', async () => {
    const { charts } = await read('/v1/reports/totals?from=2026-03-01&to=2026-03-10')
    expect(charts.summary).toEqual({
      finished: { produced: '30', sold: '10', closing: '20' }, lem: { produced: '25.5', sold: '20', closing: '45.5' }, loss: { kg: '10', percent: '25' },
    })
    expect(charts.step).toBe('day')
    expect(charts.parts).toHaveLength(10)
    expect(charts.weekly.map((part: any) => [part.from, part.to, part.finished.produced])).toEqual([['2026-03-01', '2026-03-07', '30'], ['2026-03-08', '2026-03-10', '0']])
    expect(charts.parts[1]).toEqual({
      from: '2026-03-02', to: '2026-03-02', finished: { produced: '30', sold: '10' }, lem: { produced: '25.5', sold: '20' }, losses: [{ line: 'flexible', percent: '25' }],
    })
  })
  it('запас сырья: расход за 30 дней до конца периода, даже если сам период короче', async () => {
    const stock = async (to: string) => (await read(`/v1/reports/totals?from=${to}&to=${to}`)).charts.stock
    // 36 кг за 30 дней: 28 + 8, без переплавки. Расход 5 февраля старше 30 дней.
    expect(await stock('2026-03-10')).toEqual([{ product_id: ids.biji, name: 'BIJI', line: null, unit: 'kg', closing: '107', days: 89 }])
    expect(await stock('2026-02-10')).toEqual([{ product_id: ids.biji, name: 'BIJI', line: null, unit: 'kg', closing: '130', days: 390 }])
    await admin`update app.products set status = 'hidden' where id = ${ids.biji}`
    expect(await stock('2026-03-10')).toEqual([])
  })
  it('внутри одного дня запаса первым идёт то, что уже закончилось', async () => {
    for (const [name, sort_order, qty] of [['SEDIKIT', 10, 1], ['HABIS', 11, 0], ['MINUS', 12, -0.5]] as const) {
      const id = await insertProduct({ name, sort_order })
      await insertEntry({ product_id: id, work_date: '2026-03-05', qty_in: 90 + qty, qty_out: 90 })
    }
    const { stock } = (await read('/v1/reports/totals?from=2026-03-01&to=2026-03-10')).charts
    expect(stock.slice(0, 3).map((row: any) => [row.name, row.days])).toEqual([['MINUS', -1], ['HABIS', 0], ['SEDIKIT', 0]])
  })
  it('начальный остаток есть в списке пересчётов, но без разницы', async () => {
    const { counts } = await read('/v1/reports/totals?from=2026-01-01&to=2026-01-31')
    expect(counts.map((row: any) => [row.qty, row.expected, row.difference])).toEqual([['50', null, null], ['100', null, null]])
  })
  it('начальный остаток определяется по самой позиции, а не по всей фабрике', async () => {
    await insertCount({ product_id: ids.idle, count_date: '2026-03-09', qty: 50 })
    await insertCount({ product_id: ids.size, count_date: '2026-02-01', qty: 45 })
    const late = await read('/v1/reports/totals?from=2026-03-09&to=2026-03-09')
    expect(late.counts).toEqual([{ product_id: ids.idle, date: '2026-03-09', expected: null, qty: '50', difference: null, note: null }])
    expect((await read('/v1/reports/day?date=2026-03-09')).products[0]).toMatchObject({ name: 'IDLE', expected: null, count: '50' })
    const second = await read('/v1/reports/totals?from=2026-02-01&to=2026-02-01')
    expect(second.counts).toEqual([{ product_id: ids.size, date: '2026-02-01', expected: '50', qty: '45', difference: '-5', note: null }])
  })
})

describe('расшифровка главного числа', () => {
  const details = (metric: string, group: string, period = 'from=2026-03-01&to=2026-03-10') => read(`/v1/reports/details?${period}&metric=${metric}&group=${group}`)
  it('позиции со своей единицей, вкладом в кг и последней датой', async () => {
    expect(await details('sold', 'finished')).toEqual({
      from: '2026-03-01', to: '2026-03-10', metric: 'sold', group: 'finished', kg: '10',
      items: [{ id: ids.bungkus, kind: 'finished', line: 'flexible', name: 'BUNGKUS', unit: 'pack', kg_per_pack: '2.5', size_code: null, status: 'active', last_in: '2026-03-02', last_out: '2026-03-02', last_date: '2026-03-02', qty: '4', kg: '10' }],
    })
  })
  it('в выпуск не попадают заготовки, отходы и PP PACK, у Mesin Lem — размеры L', async () => {
    const names = async (metric: string, group: string) => (await details(metric, group)).items.map((row: any) => row.name)
    expect(await names('produced', 'finished')).toEqual(['BUNGKUS'])
    expect(await names('produced', 'lem')).toEqual(['10X20'])
  })
  it.each(['from=2026-03-01&to=2026-03-10', 'from=2026-02-10&to=2026-02-12'])('итог равен главному числу: %s', async (period) => {
    const { summary } = (await read(`/v1/reports/totals?${period}`)).charts
    for (const group of ['finished', 'lem']) for (const metric of ['produced', 'sold', 'closing']) expect((await details(metric, group, period)).kg).toBe(summary[group][metric])
  })
  it('остаток без движения в периоде есть, последней даты у него нет', async () => {
    expect((await details('closing', 'lem', 'from=2026-02-10&to=2026-02-12')).items).toMatchObject([{ name: '10X20', qty: '50', last_in: null, last_out: null, last_date: null }])
  })
})

describe('позиции по дням', () => {
  it('остаток накануне и дни с движением или пересчётом', async () => {
    const report = await read('/v1/reports/days?from=2026-03-01&to=2026-03-10&section=jenis')
    expect(report.products.map((row: any) => row.name)).toEqual(['BIJI', 'PP PACK', 'ROLL', 'BUNGKUS', 'OLD'])
    expect(report.products[0]).toMatchObject({
      opening: '130', days: [
        { date: '2026-03-02', in: '20', out: '30', closing: '120' }, { date: '2026-03-03', in: '0', out: '0', closing: '115' },
        { date: '2026-03-04', in: '0', out: '8', closing: '107' },
      ],
    })
  })
  it('позиция с остатком без движения есть, пустая — нет', async () => {
    const { products } = await read('/v1/reports/days?from=2026-02-10&to=2026-02-12&section=lem')
    expect(products.map((row: any) => [row.name, row.opening, row.days])).toEqual([['10X20', '50', []]])
  })
  it('остаток последнего дня равен началу следующего периода', async () => {
    const [february, march] = await Promise.all(['2026-02-01&to=2026-02-28', '2026-03-01&to=2026-03-10'].map((period) => read(`/v1/reports/days?section=jenis&from=${period}`)))
    expect(february.products[0].days.at(-1).closing).toBe(march.products[0].opening)
  })
})

describe('сравнение периодов', () => {
  const compare = (query: string) => read(`/v1/reports/comparison?${query}`)
  it('числа базы равны отчёту за базу, разница — отчётам', async () => {
    await insertEntry({ product_id: ids.bungkus, work_date: '2026-02-03', qty_in: 10, qty_out: 1 })
    await insertEntry({ product_id: ids.roll, work_date: '2026-02-03', qty_out: 50 })
    const { base, reason, changes } = await compare('from=2026-03-01&to=2026-03-10&compare=previous&period=month')
    expect([base, reason]).toEqual([{ from: '2026-02-01', to: '2026-02-10' }, null])
    const summary = async (period: string) => (await read(`/v1/reports/totals?${period}`)).charts.summary
    const [now, before] = [await summary('from=2026-03-01&to=2026-03-10'), await summary('from=2026-02-01&to=2026-02-10')]
    for (const group of ['finished', 'lem']) for (const metric of ['produced', 'sold', 'closing']) {
      expect(changes[group][metric].base).toBe(before[group][metric])
      expect(Number(changes[group][metric].difference)).toBeCloseTo(now[group][metric] - before[group][metric])
    }
    // 12 упаковок по 2,5 кг против 10.
    expect(changes.finished.produced).toEqual({ base: '25', difference: '5', percent: '20' })
    expect(changes.finished.since).toBe('2026-02-03')
    expect(changes.loss).toEqual({ base: before.loss.percent, difference: '-25' })
  })
  it('подтверждённый ноль и отсутствие данных — разное', async () => {
    const { changes } = await compare('from=2026-03-01&to=2026-03-10&compare=previous&period=month')
    // У 10X20 есть начальный остаток на 31 января, поэтому ноль в феврале настоящий. BUNGKUS тогда ещё не вели.
    expect(changes.lem).toMatchObject({ produced: { base: '0', difference: '25.5', percent: null }, closing: { base: '50' }, since: null })
    expect(changes).toMatchObject({ finished: { produced: null, sold: null, closing: null }, loss: null })
  })
  it('год назад данных нет, а слишком ранние даты недоступны', async () => {
    expect((await compare('from=2026-03-01&to=2026-03-10&compare=year&period=month'))).toMatchObject({ base: { from: '2025-03-01', to: '2025-03-10' }, changes: { lem: { produced: null, closing: null } } })
    expect((await compare('from=2000-01-05&to=2000-01-06&compare=year&period=days'))).toMatchObject({ base: null, reason: 'too_early', changes: null })
  })
  it('отменённый пересчёт и пустая запись историю не начинают', async () => {
    await insertEntry({ product_id: ids.bungkus, work_date: '2026-02-02', qty_in: 0 })
    await insertCount({ product_id: ids.bungkus, count_date: '2026-02-01', qty: 3 })
    await admin`update app.stock_counts set status = 'cancelled' where product_id = ${ids.bungkus}`
    expect((await compare('from=2026-03-01&to=2026-03-10&compare=previous&period=month')).changes.finished.closing).toBeNull()
  })
})

it.each([
  ['/v1/reports/day?date=2026-03-11', 'DATE_IN_FUTURE'],
  ['/v1/reports/day?date=2026-02-30', 'VALIDATION_FAILED'],
  ['/v1/reports/totals?from=2026-03-01&to=2026-03-11', 'DATE_IN_FUTURE'],
  ['/v1/reports/totals?from=2026-03-02&to=2026-03-01', 'VALIDATION_FAILED'],
  ['/v1/reports/totals?from=2025-03-09&to=2026-03-10', 'VALIDATION_FAILED'],
  ['/v1/reports/totals', 'VALIDATION_FAILED'],
  ['/v1/reports/comparison?from=2026-03-01&to=2026-03-11&compare=previous&period=month', 'DATE_IN_FUTURE'],
  ['/v1/reports/comparison?from=2026-03-02&to=2026-03-10&compare=previous&period=month', 'VALIDATION_FAILED'],
  ['/v1/reports/comparison?from=2026-02-01&to=2026-03-10&compare=previous&period=month', 'VALIDATION_FAILED'],
  ['/v1/reports/comparison?from=2026-03-01&to=2026-03-10&compare=none&period=days', 'VALIDATION_FAILED'],
  ['/v1/reports/details?from=2026-03-01&to=2026-03-11&metric=sold&group=lem', 'DATE_IN_FUTURE'],
  ['/v1/reports/details?from=2026-03-01&to=2026-03-10&metric=loss&group=lem', 'VALIDATION_FAILED'],
  ['/v1/reports/details?from=2026-03-01&to=2026-03-10&metric=sold&group=raw', 'VALIDATION_FAILED'],
  ['/v1/reports/details?from=2025-03-09&to=2026-03-10&metric=sold&group=lem', 'VALIDATION_FAILED'],
  ['/v1/reports/days?from=2026-02-01&to=2026-03-04&section=lem', 'VALIDATION_FAILED'],
  ['/v1/reports/days?from=2026-03-01&to=2026-03-04&section=raw', 'VALIDATION_FAILED'],
])('нельзя: %s', async (path, code) => {
  const { status, body } = await get(path)
  expect([status, body.error.code]).toEqual([400, code])
})

it('366 дней для итогов и 31 день по дням можно', async () => {
  await read('/v1/reports/totals?from=2025-03-10&to=2026-03-10')
  await read('/v1/reports/days?from=2026-01-01&to=2026-01-31&section=lem')
})
