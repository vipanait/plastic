import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

// Два подключения, чтобы проверить одновременные запросы.
const dbs = [createDb(apiUrl), createDb(apiUrl)]
const apps = dbs.map((db) =>
  buildApp({ db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => '2026-03-10', log: () => {} }),
)
afterAll(() => Promise.all([...dbs.map((db) => db.$client.end()), admin.end()]))

const boss = randomUUID()
let bossId: string
beforeEach(async () => {
  await resetDb()
  bossId = await insertMember({ email: 'boss@example.com', role: 'admin', authUserId: boss })
})

async function call(method: string, path: string, body?: unknown, app = apps[0]!) {
  const response = await app.request(path, {
    method,
    headers: { authorization: `Bearer ${await token(boss)}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return { status: response.status, body: (await response.json()) as any }
}
const add = (body: unknown, app = apps[0]!) => call('POST', '/v1/products', body, app)
const update = (id: string, body: object) => call('PATCH', `/v1/products/${id}`, { version: 1, ...body })
const failure = (status: number, code: string, fields?: string[]) => ({ status, body: { error: { code, ...(fields ? { fields } : {}) } } })

it('список: активные и скрытые, в порядке формы', async () => {
  await insertProduct({ name: 'BS', kind: 'waste', sort_order: 1 })
  await insertProduct({ name: 'PE PACK', sort_order: 3 })
  await insertProduct({ name: 'BIJI PPY', sort_order: 2, status: 'hidden' })
  await insertSize('10X20')
  await insertSize('6X15')
  const { body } = await call('GET', '/v1/products')
  expect(body.products.map((p: any) => [p.name, p.status])).toEqual([
    ['6X15', 'active'], ['10X20', 'active'], ['BIJI PPY', 'hidden'], ['PE PACK', 'active'], ['BS', 'active'],
  ])
})

describe('добавление', () => {
  it('размер: каноническое имя и код', async () => {
    expect(await add({ kind: 'lem', name: '10х20x0,8 l' })).toEqual({
      status: 201,
      body: {
        id: expect.any(String), kind: 'lem', name: '10X20X0.8 L', line: null, unit: 'kg', kg_per_pack: null, size_code: '108',
        is_pp_pack: false, status: 'active', has_entries: false, version: 1,
      },
    })
    expect([...(await admin`select size_width, size_thickness, size_mark, created_by from app.products`)]).toEqual([
      { size_width: '10.00', size_thickness: '0.80', size_mark: 'L', created_by: bossId },
    ])
  })

  it('упаковки с весом; новая позиция последняя в разделе', async () => {
    await insertProduct({ name: 'W PACK 1KG', kind: 'finished', sort_order: 40 })
    expect((await add({ kind: 'finished', name: 'WARNA BESAR 5', line: 'warna', unit: 'pack', kg_per_pack: '5.35' })).body).toMatchObject({ kg_per_pack: '5.35', line: 'warna' })
    const { body } = await call('GET', '/v1/products')
    expect(body.products.map((p: any) => [p.name, p.kg_per_pack])).toEqual([['W PACK 1KG', null], ['WARNA BESAR 5', '5.35']])
  })

  it.each([
    [{ kind: 'lem', name: 'BIG' }, 'INVALID_SIZE', ['name']],
    [{ kind: 'raw', name: ' ' }, 'INVALID_PRODUCT_NAME', ['name']],
    [{ kind: 'raw', name: 'X', line: 'warna' }, 'INVALID_PRODUCT', ['line']],
    [{ kind: 'finished', name: 'X', unit: 'pack' }, 'INVALID_PRODUCT', ['kg_per_pack']],
    [{ kind: 'toy', name: 'X' }, 'VALIDATION_FAILED', ['kind']],
    [{ kind: 'raw', name: 'X', is_pp_pack: true }, 'VALIDATION_FAILED', ['is_pp_pack']],
  ])('%o → %s', async (body, code, fields) => expect(await add(body)).toEqual(failure(400, code, fields)))

  it('название занято, регистр и пробелы не важны', async () => {
    await insertProduct({ name: 'BIJI PPY' })
    expect(await add({ kind: 'raw', name: ' biji  ppy' })).toEqual(failure(409, 'PRODUCT_ALREADY_EXISTS', ['name']))
  })

  it('два администратора добавляют одно и то же одновременно: одно 201, одно 409', async () => {
    const answers = await Promise.all(apps.map((app) => add({ kind: 'lem', name: '10X20' }, app)))
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409])
  })
})

describe('правка', () => {
  it('без записей меняется всё, версия растёт', async () => {
    const id = await insertProduct({ name: 'X' })
    expect(await update(id, { kind: 'finished', name: 'Y', line: 'pop_ice', unit: 'pack', kg_per_pack: '4' })).toMatchObject({
      status: 200, body: { kind: 'finished', name: 'Y', line: 'pop_ice', unit: 'pack', kg_per_pack: '4', version: 2 },
    })
    expect(await update(id, { name: 'Z' })).toEqual(failure(409, 'VERSION_CONFLICT'))
  })

  it('с записями вес заперт, название нет; нулевая запись не считается', async () => {
    const id = await insertProduct({ name: 'X', kind: 'finished', line: 'warna', unit: 'pack', kg_per_pack: 3 })
    await insertEntry({ product_id: id, work_date: '2026-03-01' })
    expect((await update(id, { kg_per_pack: '3.5' })).body).toMatchObject({ kg_per_pack: '3.5', has_entries: false })
    await insertEntry({ product_id: id, work_date: '2026-03-02', qty_in: 5 })
    expect(await call('PATCH', `/v1/products/${id}`, { version: 2, kg_per_pack: '4' })).toEqual(failure(409, 'PRODUCT_HAS_ENTRIES', ['kg_per_pack']))
    expect(await call('PATCH', `/v1/products/${id}`, { version: 2, name: 'Y' })).toMatchObject({ status: 200, body: { name: 'Y', has_entries: true } })
  })

  it('пересчёт тоже запирает вес', async () => {
    const id = await insertProduct({ name: 'X', kind: 'finished', unit: 'pack', kg_per_pack: 3 })
    await insertCount({ product_id: id, count_date: '2026-03-01', qty: 0 })
    expect(await update(id, { kg_per_pack: '4' })).toEqual(failure(409, 'PRODUCT_HAS_ENTRIES', ['kg_per_pack']))
  })

  it('первая запись и смена веса одновременно: вес ждёт запись и не меняется', async () => {
    const id = await insertProduct({ name: 'X', kind: 'finished', unit: 'pack', kg_per_pack: 3 })
    await admin`insert into app.work_days (work_date) values ('2026-03-01')`
    let answer: ReturnType<typeof update> | undefined
    await admin.begin(async (tx) => {
      await tx`insert into app.day_entries (product_id, work_date, qty_in) values (${id}, '2026-03-01', 5)`
      answer = update(id, { kg_per_pack: '4' })
      // Ждём, пока правка упрётся в блокировку, иначе порядок был бы случайным.
      await expect.poll(async () => (await tx`select 1 from pg_locks where not granted`).length, { timeout: 5000 }).toBeGreaterThan(0)
    })
    expect(await answer).toEqual(failure(409, 'PRODUCT_HAS_ENTRIES', ['kg_per_pack']))
  })

  it('PP PACK скрыть нельзя', async () => {
    const id = await insertProduct({ name: 'PP PACK', is_pp_pack: true })
    expect(await update(id, { status: 'hidden' })).toEqual(failure(409, 'PP_PACK_REQUIRED'))
  })

  it('новое название занято', async () => {
    await insertProduct({ name: 'A' })
    expect(await update(await insertProduct({ name: 'B' }), { name: 'a' })).toEqual(failure(409, 'PRODUCT_ALREADY_EXISTS', ['name']))
  })

  it('нет такой позиции', async () => expect(await update(randomUUID(), { name: 'A' })).toEqual(failure(404, 'PRODUCT_NOT_FOUND')))
  it('правка без изменений', async () => expect(await update(await insertProduct(), {})).toMatchObject(failure(400, 'VALIDATION_FAILED')))

  it('скрыть можно только без остатка, вернуть — всегда', async () => {
    const id = await insertProduct()
    await insertEntry({ product_id: id, work_date: '2026-03-01', qty_in: 5 })
    expect(await update(id, { status: 'hidden' })).toEqual(failure(409, 'PRODUCT_HAS_BALANCE'))
    await insertEntry({ product_id: id, work_date: '2026-03-02', qty_out: 5 })
    expect((await update(id, { status: 'hidden' })).body).toMatchObject({ status: 'hidden', version: 2 })
    expect((await call('PATCH', `/v1/products/${id}`, { version: 2, status: 'active' })).body).toMatchObject({ status: 'active', version: 3 })
  })
})

it('журнал хранит автора, «было» и «стало»; отказ следа не оставляет', async () => {
  const { body } = await add({ kind: 'raw', name: 'A' })
  await update(body.id, { name: 'B' })
  await update(body.id, { name: 'C' })
  const state = (name: string) => ({ kind: 'raw', name, line: null, unit: 'kg', kgPerPack: null, status: 'active' })
  expect([...(await admin`select actor_id, action, entity, entity_id, before, after from app.audit_log order by id`)]).toEqual([
    { actor_id: bossId, action: 'product.added', entity: 'product', entity_id: body.id, before: null, after: state('A') },
    { actor_id: bossId, action: 'product.updated', entity: 'product', entity_id: body.id, before: state('A'), after: state('B') },
  ])
})
