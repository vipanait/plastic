import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const DAY = '2026-03-10'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => DAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
let biji: string
beforeEach(async () => {
  await resetDb()
  await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
  biji = await insertProduct({ name: 'BIJI' })
  await insertCount({ product_id: biji, count_date: '2026-02-28', qty: 10, source: 'import' })
  await insertEntry({ product_id: biji, work_date: '2026-03-05', qty_in: 20, qty_out: 5 })
})

async function call(method: string, path: string, body?: object, user = boss) {
  const response = await app.request(path, {
    method, headers: { authorization: `Bearer ${await token(user)}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: (await response.json()) as any }
}
const look = async (date = '2026-03-05') => (await call('GET', `/v1/stock-counts?product_id=${biji}&date=${date}`)).body
const add = (change: object = {}) => call('POST', '/v1/stock-counts', { product_id: biji, date: '2026-03-05', qty: '22.50', note: 'Gudang', ...change })
const change = (id: string, body: object) => call('PATCH', `/v1/stock-counts/${id}`, body)
const failed = (status: number, code: string) => ({ status, body: { error: { code } } })
const log = () => admin`select action, entity, before, after from app.audit_log where entity = 'stock_count' order by id`
const opening = async (date: string) => (await call('GET', `/v1/days/${date}`)).body.products[0].opening

it('остаток по расчёту, новый пересчёт и остаток после него', async () => {
  expect(await look()).toEqual({ expected: '25', count: null })
  const added = await add()
  expect(added).toMatchObject({ status: 201, body: { expected: '25', count: { qty: '22.5', note: 'Gudang', source: 'person', version: 1 } } })
  expect(await look()).toEqual(added.body)
  expect(await opening('2026-03-06')).toBe('22.5')
  expect(await log()).toEqual([
    { action: 'count.saved', entity: 'stock_count', before: null, after: { product_id: biji, date: '2026-03-05', qty: '22.5', note: 'Gudang' } },
  ])
})

it('правка меняет число и примечание, отмена возвращает расчёт', async () => {
  const { id } = (await add()).body.count
  expect(await change(id, { version: 1, qty: '24', note: '  ' })).toMatchObject({ status: 200, body: { count: { id, qty: '24', note: null, version: 2 } } })
  expect(await change(id, { version: 2, status: 'cancelled' })).toEqual({ status: 200, body: { expected: '25', count: null } })
  expect(await opening('2026-03-06')).toBe('25')
  expect((await log()).map((row) => [row.action, row.before?.qty ?? null, row.after.qty])).toEqual([
    ['count.saved', null, '22.5'], ['count.saved', '22.5', '24'], ['count.cancelled', '24', '24'],
  ])
  // Отменённый пересчёт не мешает сделать новый.
  expect((await add({ qty: '1' })).status).toBe(201)
})

it('перенесённый из Excel пересчёт тоже можно исправить', async () => {
  const { count } = await look('2026-02-28')
  expect(count).toMatchObject({ qty: '10', source: 'import' })
  expect(await change(count.id, { version: 1, qty: '11', note: null })).toMatchObject({ status: 200, body: { expected: '0', count: { qty: '11', source: 'person' } } })
})

it('повтор после потерянного ответа не создаёт второй и не ошибка', async () => {
  const first = await add()
  expect((await add()).body).toEqual(first.body)
  expect(await log()).toHaveLength(1)
  expect(await change(first.body.count.id, { version: 1, qty: '7', note: null })).toMatchObject({ status: 200 })
  expect(await change(first.body.count.id, { version: 1, qty: '7', note: null })).toMatchObject({ status: 200, body: { count: { version: 2 } } })
  expect(await log()).toHaveLength(2)
})

it('чужой пересчёт не затирается', async () => {
  const { id } = (await add()).body.count
  expect(await add({ qty: '99' })).toMatchObject(failed(409, 'VERSION_CONFLICT'))
  await change(id, { version: 1, qty: '5', note: null })
  expect(await change(id, { version: 1, qty: '6', note: null })).toMatchObject(failed(409, 'VERSION_CONFLICT'))
  expect(await change(id, { version: 1, status: 'cancelled' })).toMatchObject(failed(409, 'VERSION_CONFLICT'))
})

it('одновременно сохранить можно только один', async () => {
  const results = await Promise.all([add({ qty: '1' }), add({ qty: '2' })])
  expect(results.map((result) => result.status).sort()).toEqual([201, 409])
})

it.each([
  ['завтра', { date: '2026-03-11' }, 400, 'DATE_IN_FUTURE'],
  ['меньше нуля', { qty: '-1' }, 400, 'INVALID_QUANTITY'],
  ['три знака', { qty: '1.234' }, 400, 'INVALID_QUANTITY'],
  ['чужая позиция', { product_id: randomUUID() }, 404, 'PRODUCT_NOT_FOUND'],
  ['длинное примечание', { note: 'x'.repeat(501) }, 400, 'VALIDATION_FAILED'],
])('нельзя: %s', async (_name, body, status, code) => {
  expect(await add(body)).toMatchObject(failed(status, code))
})

it('у скрытой позиции остаток не меняется', async () => {
  const { id } = (await add({ qty: '0' })).body.count
  await admin`update app.products set status = 'hidden' where id = ${biji}`
  expect(await add({ date: '2026-03-06' })).toMatchObject(failed(409, 'PRODUCT_HIDDEN'))
  expect(await change(id, { version: 1, status: 'cancelled' })).toMatchObject(failed(409, 'PRODUCT_HIDDEN'))
})

it('несуществующий и отменённый пересчёт', async () => {
  expect(await change(randomUUID(), { version: 1, qty: '1', note: null })).toMatchObject(failed(404, 'COUNT_NOT_FOUND'))
  const { id } = (await add()).body.count
  await change(id, { version: 1, status: 'cancelled' })
  expect(await change(id, { version: 2, qty: '1', note: null })).toMatchObject(failed(404, 'COUNT_NOT_FOUND'))
})

it('работнику исправление остатка закрыто', async () => {
  expect(await call('POST', '/v1/stock-counts', { product_id: biji, date: DAY, qty: '1', note: null }, worker)).toMatchObject(failed(403, 'FORBIDDEN'))
})

it('пересчёты дня, их правки и отмены видны в истории этого дня, работнику тоже', async () => {
  const { id } = (await add()).body.count
  await change(id, { version: 1, qty: '24', note: null })
  await change(id, { version: 2, status: 'cancelled' })
  const history = (await call('GET', '/v1/days/2026-03-05/history', undefined, worker)).body
  const by = { name: 'Dewi', role: 'admin' }
  const common = { at: expect.any(String), by, product_id: biji, name: 'BIJI' }
  expect(history.counts).toEqual([
    { ...common, cancelled: true, before: '24', after: '24', previous_note: null, note: null },
    { ...common, cancelled: false, before: '22.5', after: '24', previous_note: 'Gudang', note: null },
    { ...common, cancelled: false, before: null, after: '22.5', previous_note: null, note: 'Gudang' },
  ])
  expect((await call('GET', `/v1/days/2026-03-05/history?product_id=${randomUUID()}`)).body.counts).toEqual([])
  expect((await call('GET', '/v1/days/2026-03-06/history')).body.counts).toEqual([])
})
