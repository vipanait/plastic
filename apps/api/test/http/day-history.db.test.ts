import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertEntry, insertMember, insertProduct, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const DAY = '2026-03-10'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => DAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
beforeEach(async () => {
  await resetDb()
  await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
})

async function call(path: string, user = worker, body?: object) {
  const response = await app.request(path, {
    method: body ? 'PATCH' : 'GET', headers: { authorization: `Bearer ${await token(user)}`, 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: (await response.json()) as any }
}
const amounts = (change: object = {}) => ({ in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false, ...change })
async function save(product_id: string, version: number, change: object, user = worker, confirmed: object[] = []) {
  expect((await call(`/v1/days/${DAY}`, user, { entries: [{ product_id, version, ...amounts(change) }], confirmed })).status).toBe(200)
}
const history = async (query = '', user = worker) => (await call(`/v1/days/${DAY}/history${query}`, user)).body

it('правки двух людей от новых к старым: кто, роль, когда, было и стало', async () => {
  const id = await insertProduct({ name: 'BIJI' })
  await insertEntry({ product_id: id, work_date: '2026-03-01', qty_in: 1000 })
  await save(id, 0, { out: '25' })
  const large = { product_id: id, code: 'UNUSUALLY_LARGE', column: 'in' }
  await save(id, 1, { in: '6000', out: '250' }, boss, [large])
  const result = await call(`/v1/days/${DAY}/history`)
  expect(result.body).toEqual({
    imported: false, counts: [],
    changes: [
      {
        at: expect.stringMatching(/Z$/), by: { name: 'Dewi', role: 'admin' },
        inks: null, items: [{ product_id: id, name: 'BIJI', before: amounts({ out: '25' }), after: amounts({ in: '6000', out: '250' }), confirmed: ['UNUSUALLY_LARGE'] }],
      },
      { at: expect.stringMatching(/Z$/), by: { name: 'Budi', role: 'worker' }, inks: null, items: [{ product_id: id, name: 'BIJI', before: amounts(), after: amounts({ out: '25' }), confirmed: [] }] },
    ],
  })
  expect(JSON.stringify(result.body)).not.toContain('@')
})

it('одна позиция: правки без неё не показаны', async () => {
  const [a, b] = [await insertProduct(), await insertProduct({ name: 'B' })]
  await save(a, 0, { in: '1' })
  await save(b, 0, { in: '2' })
  const { changes } = await history(`?product_id=${a}`)
  expect(changes).toHaveLength(1)
  expect(changes[0].items.map((item: any) => item.product_id)).toEqual([a])
})

it('автоматический приход PP PACK отмечен', async () => {
  const pack = await insertProduct({ name: 'PP PACK', is_pp_pack: true })
  await save(await insertSize('10X20 L'), 0, { in: '10' })
  const { changes } = await history()
  expect(changes[0].items.map((item: any) => [item.name, item.after.in, item.after.in_is_auto])).toEqual([['10X20 L', '10', false], ['PP PACK', '10', true]])
  expect((await history(`?product_id=${pack}`)).changes).toHaveLength(1)
})

it('данные из Excel отмечены и после правки', async () => {
  const [a, b] = [await insertProduct(), await insertProduct({ name: 'B' })]
  await insertEntry({ product_id: a, work_date: DAY, qty_in: 5 })
  expect(await history()).toEqual({ changes: [], counts: [], imported: true })
  await save(a, 1, { in: '6' })
  expect((await history()).imported).toBe(true)
  expect((await history(`?product_id=${b}`)).imported).toBe(false)
})

it('пустой день: истории нет', async () => {
  expect(await history()).toEqual({ changes: [], counts: [], imported: false })
})

it('права те же, что у дня', async () => {
  expect((await call('/v1/days/2026-03-03/history')).body.error.code).toBe('DAY_CLOSED')
  expect((await call('/v1/days/2026-03-03/history', boss)).status).toBe(200)
  expect((await call(`/v1/days/${DAY}/history?product_id=1`, boss)).body.error.code).toBe('VALIDATION_FAILED')
})
