import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, insertRoll, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const TODAY = '2026-03-10'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null },
  today: () => TODAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
let bossId: string
beforeEach(async () => {
  await resetDb()
  bossId = await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
})

async function get(path: string, user = worker) {
  const response = await app.request(path, { headers: { authorization: `Bearer ${await token(user)}` } })
  return { status: response.status, body: (await response.json()) as any }
}
const failure = (status: number, code: string) => ({ status, body: { error: { code } } })
/** Этапы дня без отметок: сколько внесено в каждом. */
const unmarked = (filled: Record<string, number> = {}) => Object.fromEntries(['roll', 'sablon', 'lem', 'raw', 'goods'].map((stage) =>
  [stage, { status: filled[stage] ? 'started' : 'empty', filled: filled[stage] ?? 0, marked_at: null, marked_by: null }]))
const find = (body: any, id: string) => body.products.find((item: any) => item.id === id)

describe('список дней', () => {
  it('по умолчанию последние 7 дней, сегодня — по фабрике, автор — имя без email', async () => {
    const id = await insertProduct()
    await insertEntry({ product_id: id, work_date: '2026-03-03', qty_in: 1 })
    await insertEntry({ product_id: id, work_date: '2026-03-04', qty_in: 1 })
    await admin`update app.work_days set updated_by = ${bossId} where work_date = '2026-03-04'`
    expect(await get('/v1/days')).toEqual({
      status: 200,
      body: {
        today: TODAY, first_open: '2026-03-04',
        days: [{ date: '2026-03-04', status: 'partial', filled: { lem: 0, jenis: 1, roll: 0 }, stages: unmarked({ raw: 1 }), updated_at: expect.stringMatching(/^2\d{3}-.*Z$/), updated_by: 'Dewi' }],
      },
    })
    expect((await get('/v1/days', boss)).body.first_open).toBeNull()
  })

  it('статусы: автоматический приход PP PACK и нули не считаются', async () => {
    const raw = await insertProduct()
    const size = await insertSize('10X20 L')
    const pack = await insertProduct({ name: 'PP PACK', is_pp_pack: true })
    await insertEntry({ product_id: size, work_date: '2026-03-05', qty_in: 5 })
    await insertEntry({ product_id: pack, work_date: '2026-03-05', qty_in: 5, in_is_auto: true })
    await insertEntry({ product_id: size, work_date: '2026-03-06', qty_in: 5 })
    await insertEntry({ product_id: raw, work_date: '2026-03-06', qty_out: 5 })
    await insertEntry({ product_id: size, work_date: '2026-03-07', qty_in: 5 })
    await insertEntry({ product_id: pack, work_date: '2026-03-07', qty_in: 5, qty_out: 1, in_is_auto: true })
    await insertEntry({ product_id: raw, work_date: '2026-03-08' })
    const { body } = await get('/v1/days')
    expect(body.days.map((day: any) => [day.date, day.status])).toEqual([
      ['2026-03-08', 'empty'], ['2026-03-07', 'full'], ['2026-03-06', 'full'], ['2026-03-05', 'partial'],
    ])
    expect(body.days.map((day: any) => day.filled)).toEqual([{ lem: 0, jenis: 0, roll: 0 }, { lem: 1, jenis: 1, roll: 0 }, { lem: 1, jenis: 1, roll: 0 }, { lem: 1, jenis: 0, roll: 0 }])
  })

  it('с первого дня Roll PP день полный только вместе с ней; сырьё PP — часть Roll PP', async () => {
    const [raw, size, ppf] = [await insertProduct(), await insertSize('10X20'), await insertProduct({ name: 'PPF', line: 'pp' })]
    const roll = await insertRoll('10X0.3')
    for (const work_date of ['2026-03-05', '2026-03-06', '2026-03-07']) for (const product_id of [raw, size]) await insertEntry({ product_id, work_date, qty_in: 5 })
    await insertEntry({ product_id: roll, work_date: '2026-03-05', qty_in: 0 })
    await insertEntry({ product_id: ppf, work_date: '2026-03-06', qty_in: 5 })
    await insertEntry({ product_id: roll, work_date: '2026-03-08', qty_in: 5 })
    const { body } = await get('/v1/days')
    expect(body.days.map((day: any) => [day.date, day.status, day.filled])).toEqual([
      ['2026-03-08', 'partial', { lem: 0, jenis: 0, roll: 1 }], ['2026-03-07', 'partial', { lem: 1, jenis: 1, roll: 0 }],
      ['2026-03-06', 'full', { lem: 1, jenis: 1, roll: 1 }], ['2026-03-05', 'full', { lem: 1, jenis: 1, roll: 0 }],
    ])
  })

  it('работник не видит дни старше семи, администратор видит', async () => {
    const path = '/v1/days?from=2026-02-01&to=2026-02-28'
    expect(await get(path)).toEqual(failure(403, 'DAY_CLOSED'))
    expect((await get(path, boss)).status).toBe(200)
  })

  it.each(['from=2026-02-30&to=2026-03-01', 'from=2026-03-05', 'from=2026-03-05&to=2026-03-01', 'from=2026-01-01&to=2026-03-10'])(
    'неверный период: %s', async (query) => {
      expect(await get(`/v1/days?${query}`, boss)).toMatchObject({ status: 400, body: { error: { code: 'VALIDATION_FAILED' } } })
    },
  )
})

describe('день', () => {
  it('всё для формы: остаток накануне, запись, обычные числа без самого дня', async () => {
    const id = await insertProduct({ name: 'WARNA', kind: 'finished', line: 'warna', unit: 'pack', kg_per_pack: 5.35 })
    await insertEntry({ product_id: id, work_date: '2026-03-07', qty_in: 30 })
    await insertEntry({ product_id: id, work_date: '2026-03-08', qty_in: 10, qty_out: 4 })
    await insertEntry({ product_id: id, work_date: '2026-03-09', qty_in: 500, qty_returned: 2, qty_out: 3, qty_out_other: 1, out_reason: 'defect', version: 4 })
    const { status, body } = await get('/v1/days/2026-03-09')
    expect(status).toBe(200)
    expect(body).toEqual({
      date: '2026-03-09', today: TODAY, updated_at: expect.any(String), updated_by: null, stages: unmarked({ goods: 1 }), inks: { ink_kg: '0', thinner_l: '0' },
      products: [{
        id, kind: 'finished', line: 'warna', name: 'WARNA', unit: 'pack', kg_per_pack: '5.35', size_code: null, size_mark: null, is_pp_pack: false, status: 'active',
        opening: '36', count: null,
        entry: { in: '500', returned: '2', out: '3', out_other: '1', out_reason: 'defect', in_is_auto: false, version: 4 },
        usual: { in_max: '30', in_count: 2, out_max: '4', out_count: 1, entries: 2, in_filled: 2, out_filled: 1 },
      }],
    })
  })

  it('пересчёт накануне меняет остаток, пересчёт этого дня показан отдельно', async () => {
    const id = await insertProduct()
    await insertEntry({ product_id: id, work_date: '2026-03-07', qty_in: 30 })
    await insertCount({ product_id: id, count_date: '2026-03-08', qty: 7 })
    await insertCount({ product_id: id, count_date: '2026-03-09', qty: '6.5' })
    await insertCount({ product_id: id, count_date: '2026-03-10', qty: 1, status: 'cancelled' })
    expect(find((await get('/v1/days/2026-03-09')).body, id)).toMatchObject({ opening: '7', count: '6.5', entry: null })
    expect(find((await get('/v1/days/2026-03-10')).body, id)).toMatchObject({ opening: '6.5', count: null })
  })

  it('скрытая позиция видна только в днях, где по ней есть запись; порядок формы', async () => {
    const hidden = await insertProduct({ name: 'OLD', status: 'hidden', sort_order: 1 })
    await insertEntry({ product_id: hidden, work_date: '2026-03-08', qty_in: 1 })
    await insertEntry({ product_id: hidden, work_date: '2026-03-09' })
    await insertProduct({ name: 'BS', kind: 'waste' })
    await insertSize('10X20 L')
    const names = async (date: string) => (await get(`/v1/days/${date}`)).body.products.map((item: any) => item.name)
    expect(await names('2026-03-08')).toEqual(['10X20 L', 'OLD', 'BS'])
    expect(await names('2026-03-09')).toEqual(['10X20 L', 'BS'])
  })

  it('просмотр пустого дня ничего не создаёт', async () => {
    expect((await get('/v1/days/2026-03-10')).body).toMatchObject({ updated_at: null, updated_by: null, products: [] })
    expect(await admin`select 1 from app.work_days`).toHaveLength(0)
  })

  it('для обычных чисел берутся последние 60 записей', async () => {
    const id = await insertProduct()
    await admin`insert into app.work_days (work_date) select '2025-12-01'::date + n from generate_series(0, 70) n`
    await admin`insert into app.day_entries (product_id, work_date, qty_in) select ${id}, '2025-12-01'::date + n, case when n < 11 then 900 else 10 end from generate_series(0, 70) n`
    expect(find((await get('/v1/days/2026-03-10')).body, id).usual).toEqual({ in_max: '10', in_count: 60, out_max: '0', out_count: 0, entries: 60, in_filled: 60, out_filled: 0 })
  })

  it.each([
    ['2026-03-03', () => worker, failure(403, 'DAY_CLOSED')],
    ['2026-03-11', () => boss, failure(400, 'DATE_IN_FUTURE')],
    ['0000-01-01', () => boss, { status: 400, body: { error: { code: 'VALIDATION_FAILED', fields: ['date'] } } }],
    ['2026-02-30', () => boss, { status: 400, body: { error: { code: 'VALIDATION_FAILED', fields: ['date'] } } }],
  ])('день %s недоступен', async (date, user, expected) => {
    expect(await get(`/v1/days/${date}`, user())).toEqual(expected)
  })

  it('администратору открыт любой прошедший день', async () => {
    expect((await get('/v1/days/2020-01-01', boss)).status).toBe(200)
  })
})
