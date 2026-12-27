import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const TODAY = '2026-03-31'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => TODAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
beforeEach(async () => {
  await resetDb()
  await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
})
async function get(path: string, user = boss) {
  const response = await app.request(`/v1/reports/${path}`, { headers: { authorization: `Bearer ${await token(user)}` } })
  return { status: response.status, body: (await response.json()) as any }
}
const stock = async (query = '', date = TODAY) => {
  const { status, body } = await get(`stock?date=${date}${query}`)
  expect(status).toBe(200)
  return body
}
const names = (body: any) => body.items.map((item: any) => item.name)
/** Сырьё с начальным остатком на 31 декабря и расходом 2 марта. */
async function raw(name: string, closing: number, used = 0, values = {}) {
  const id = await insertProduct({ name, ...values })
  await insertCount({ product_id: id, count_date: '2025-12-31', qty: Math.max(0, closing + used) })
  if (used > 0) await insertEntry({ product_id: id, work_date: '2026-03-02', qty_out: used })
  return id
}

it('строка: остаток в своей единице, вес, расход, последние движение и пересчёт', async () => {
  const id = await raw('BIJI', 20, 300)
  const pack = await insertProduct({ name: 'KEMASAN', kind: 'finished', unit: 'pack', kg_per_pack: 2.5 })
  await insertCount({ product_id: pack, count_date: '2026-02-01', qty: 4 })
  const body = await stock()
  expect(body).toMatchObject({ date: TODAY, total: 2, kg: '30', page: 1, pages: 1 })
  expect(body.items.find((item: any) => item.id === id)).toEqual({
    id, name: 'BIJI', kind: 'raw', line: null, unit: 'kg', kg_per_pack: null, size_code: null, status: 'active',
    closing: '20', kg: '20', per_day: '10', cover_days: 2, history_from: null, last_move: '2026-03-02', last_count: '2025-12-31',
  })
  expect(body.items.find((item: any) => item.id === pack)).toMatchObject({ closing: '4', kg: '10', kg_per_pack: '2.5', per_day: null, cover_days: null, last_move: null, last_count: '2026-02-01' })
})

it('прошлая дата берёт остаток, расход и даты того дня', async () => {
  const id = await raw('BIJI', 20, 300)
  await insertCount({ product_id: id, count_date: '2026-03-20', qty: 90 })
  expect((await stock('', '2026-03-01')).items[0]).toMatchObject({ closing: '320', per_day: '0', cover_days: null, last_move: null, last_count: '2025-12-31' })
  expect((await stock('', '2026-03-19')).items[0]).toMatchObject({ closing: '20', cover_days: 2 })
  expect((await stock('', '2026-03-20')).items[0]).toMatchObject({ closing: '90', cover_days: 9, last_count: '2026-03-20' })
  // 2 марта входит в тридцать дней до 31 марта включительно.
  expect((await stock()).items[0]).toMatchObject({ per_day: '10' })
})

it('позиции без движения и с нулём есть, скрытая — только с остатком', async () => {
  await insertProduct({ name: 'KOSONG' })
  await insertProduct({ name: 'LAMA KOSONG', status: 'hidden' })
  await raw('LAMA', 5, 0, { status: 'hidden' })
  expect(names(await stock()).sort()).toEqual(['KOSONG', 'LAMA'])
  expect((await stock('&q=lama')).items[0]).toMatchObject({ status: 'hidden', closing: '5' })
  expect(names(await stock('&show=zero'))).toEqual(['KOSONG'])
})

it('счётчик сводки равен отбору show=low', async () => {
  await raw('DUA HARI', 20, 300)
  await raw('TUJUH HARI', 70, 300)
  await raw('NOL', 0)
  const minus = await insertProduct({ name: 'MINUS' })
  await insertEntry({ product_id: minus, work_date: '2026-01-02', qty_out: 5 })
  const body = await stock('&show=low')
  expect(names(body)).toEqual(['MINUS', 'DUA HARI'])
  expect(body.items[0]).toMatchObject({ closing: '-5', cover_days: null })
  expect((await get(`review?from=2026-03-01&to=${TODAY}`)).body.low).toBe(body.total)
  // Начало периода на срез не влияет.
  expect((await get(`review?from=2026-03-30&to=${TODAY}`)).body.low).toBe(body.total)
})

it('раздел даёт то же число, что главная карточка отчёта', async () => {
  for (const [name, qty, values] of [['JADI', 5, { kind: 'finished', line: 'flexible' }], ['ES', 7, { kind: 'finished', line: 'pop_ice' }], ['LAMA', 3, { kind: 'finished', status: 'hidden' }]] as const) await raw(name, qty, 0, values)
  for (const [name, qty] of [['10X20', 4], ['12X20 L', 9]] as const) await insertCount({ product_id: await insertSize(name), count_date: '2026-03-01', qty })
  const { summary } = (await get(`totals?from=2026-03-01&to=${TODAY}`)).body.charts
  expect((await stock('&part=finished')).kg).toBe(summary.finished.closing)
  expect((await stock('&part=lem_sale')).kg).toBe(summary.lem.closing)
  expect([summary.finished.closing, summary.lem.closing]).toEqual(['15', '4'])
})

it('страницы: итог по всем, за последней — последняя', async () => {
  await Promise.all(Array.from({ length: 53 }, (_, index) => insertProduct({ name: `P${String(index).padStart(2, '0')}` })))
  const first = await stock('&sort=name')
  const second = await stock('&sort=name&page=2')
  expect([first.items.length, first.total, first.pages, second.items.length]).toEqual([50, 53, 2, 3])
  expect(new Set([...names(first), ...names(second)]).size).toBe(53)
  expect(await stock('&sort=name&page=9')).toEqual(second)
})

it('работнику закрыто, неверные параметры отклоняются', async () => {
  expect((await get(`stock?date=${TODAY}`, worker)).status).toBe(403)
  for (const query of ['', '?date=2026-02-30', `?date=${TODAY}&show=few`, `?date=${TODAY}&part=x`, `?date=${TODAY}&sort=x`, `?date=${TODAY}&page=0`, `?date=${TODAY}&q=${'x'.repeat(81)}`]) expect((await get(`stock${query}`)).status).toBe(400)
  expect((await get('stock?date=2026-04-01')).body.error.code).toBe('DATE_IN_FUTURE')
})
