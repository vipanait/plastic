import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import cases from '../../../../packages/domain/test-data/balance.json' with { type: 'json' }
import { balancesAt } from '../../src/infrastructure/db/balances.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertProduct, insertRoll, insertSize, resetDb } from './helpers.ts'

const db = createDb(apiUrl)
beforeEach(resetDb)
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const rejected = { code: '23514' }
const taken = { code: '23505' }
const day = '2026-03-10'

describe('справочник', () => {
  it.each([
    { line: 'warna' },
    { unit: 'pack' },
    { kg_per_pack: 2 },
    { kind: 'finished', unit: 'pack', kg_per_pack: 0 },
    { size_width: 10 },
    { size_mark: 'L' },
    { kind: 'lem' },
    { kind: 'lem', size_width: 10, unit: 'pack', kg_per_pack: 2 },
    { kind: 'other' },
    { status: 'deleted' },
    { kind: 'roll', size_width: 10 },
    { kind: 'roll', size_width: 10, size_thickness: 0.3, size_mark: 'L' },
    { kind: 'roll', size_width: 10, size_thickness: 0.3, unit: 'pack', kg_per_pack: 2 },
    { kind: 'roll', size_width: 10, size_thickness: 0.3, line: 'pp' },
    { kind: 'semi', line: 'pp' },
  ])('не принимает %o', async (bad) => {
    await expect(insertProduct(bad)).rejects.toMatchObject(rejected)
  })
  it('принимает позиции каждого вида', async () => {
    await insertProduct({ name: 'S', kind: 'semi', line: 'warna' })
    await insertProduct({ name: 'F', kind: 'finished', line: 'flexible', unit: 'pack', kg_per_pack: 5.35 })
    await insertProduct({ name: 'W', kind: 'waste' })
    await insertSize('10X32 L')
    await insertRoll('10X0.10')
    await insertProduct({ name: 'PPF', line: 'pp', unit: 'pack', kg_per_pack: 25 })
    await insertProduct({ name: 'BS PP', kind: 'waste', line: 'pp' })
    await insertProduct({ name: 'HASIL SABLON', kind: 'finished', line: 'pp' })
  })
  it('название уникально, PP PACK один', async () => {
    await insertProduct({ name: 'PP PACK', is_pp_pack: true })
    await expect(insertProduct({ name: 'pp pack' })).rejects.toMatchObject(taken)
    await expect(insertProduct({ name: 'PP PACK 2', is_pp_pack: true })).rejects.toMatchObject(taken)
  })
})

describe('запись за день', () => {
  it.each([
    { qty_in: -1 },
    { qty_out: -1 },
    { qty_in: 5, qty_returned: 6 },
    { qty_out: 5, qty_out_other: 6, out_reason: 'other' },
    { qty_out: 5, qty_out_other: 5 },
    { qty_out: 5, out_reason: 'other' },
    { qty_out: 5, qty_out_other: 5, out_reason: 'gift' },
  ])('не принимает %o', async (bad) => {
    const product_id = await insertProduct()
    await expect(insertEntry({ product_id, work_date: day, ...bad })).rejects.toMatchObject(rejected)
  })
  it('одна на позицию и день', async () => {
    const product_id = await insertProduct()
    await insertEntry({ product_id, work_date: day, qty_in: 5, qty_returned: 5, qty_out: 3, qty_out_other: 1, out_reason: 'longsong' })
    await expect(insertEntry({ product_id, work_date: day })).rejects.toMatchObject(taken)
  })
})

it('действующий пересчёт один на день, после отмены можно внести новый', async () => {
  const product_id = await insertProduct()
  const id = await insertCount({ product_id, count_date: day, qty: 5 })
  await expect(insertCount({ product_id, count_date: day, qty: 6 })).rejects.toMatchObject(taken)
  await admin`update app.stock_counts set status = 'cancelled' where id = ${id}`
  await insertCount({ product_id, count_date: day, qty: 6 })
  await expect(insertCount({ product_id, count_date: '2026-03-11', qty: -1 })).rejects.toMatchObject(rejected)
})

describe('остаток в SQL', () => {
  it.each(cases)('как в домене: $name', async ({ date, counts, movements, expected }) => {
    const product_id = await insertProduct()
    for (const count of counts) await insertCount({ product_id, count_date: count.date, qty: count.qty })
    for (const movement of movements) await insertEntry({ product_id, work_date: movement.date, qty_in: movement.in, qty_out: movement.out })
    expect(await db.transaction((tx) => balancesAt(tx, { date }))).toEqual(new Map([[product_id, expected]]))
  })

  it('отменённый пересчёт не считается, без даты берутся все записи, чужие позиции не мешают', async () => {
    const first = await insertProduct({ name: 'A' })
    const second = await insertProduct({ name: 'B' })
    await insertCount({ product_id: first, count_date: day, qty: 90, status: 'cancelled' })
    await insertEntry({ product_id: first, work_date: '2030-01-01', qty_in: 4 })
    await insertCount({ product_id: second, count_date: day, qty: 7 })
    expect(await db.transaction((tx) => balancesAt(tx))).toEqual(new Map([[first, '4'], [second, '7']]))
    expect(await db.transaction((tx) => balancesAt(tx, { productIds: [second] }))).toEqual(new Map([[second, '7']]))
    expect(await db.transaction((tx) => balancesAt(tx, { productIds: [] }))).toEqual(new Map())
  })
})
