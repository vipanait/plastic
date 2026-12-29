import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, insertRoll, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const DAY = '2026-03-10'
// Два подключения, чтобы проверить одновременные сохранения.
const dbs = [createDb(apiUrl), createDb(apiUrl)]
const apps = dbs.map((db) =>
  buildApp({ db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => DAY, log: () => {} }),
)
afterAll(() => Promise.all([...dbs.map((db) => db.$client.end()), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
let workerId: string
beforeEach(async () => {
  await resetDb()
  await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  workerId = await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
})

const entry = (product_id: string, change: Record<string, unknown> = {}) =>
  ({ product_id, version: 0, in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false, ...change })
async function save(entries: object[], options: { user?: string; date?: string; confirmed?: object[]; app?: number } = {}) {
  const { user = worker, date = DAY, confirmed = [], app = 0 } = options
  const response = await apps[app]!.request(`/v1/days/${date}`, {
    method: 'PATCH', headers: { authorization: `Bearer ${await token(user)}`, 'content-type': 'application/json' }, body: JSON.stringify({ entries, confirmed }),
  })
  return { status: response.status, body: (await response.json()) as any }
}
const rejected = (status: number, code: string, items: object[]) => ({ status, body: { error: { code, items } } })
const found = (result: { body: any }, id: string) => result.body.products.find((item: any) => item.id === id)
const stored = (id: string, date = DAY) => admin`select qty_in::float, qty_out::float, in_is_auto, version, updated_by from app.day_entries where product_id = ${id} and work_date = ${date}`
const log = () => admin`select actor_id, action, entity, before, after from app.audit_log where action = 'day.saved' order by id`

describe('запись', () => {
  it('первая создаёт день, ответ — свежая форма, журнал хранит было и стало', async () => {
    const id = await insertProduct()
    const other = await insertProduct({ name: 'OTHER' })
    const result = await save([entry(id, { in: '36.30', returned: '1', out: '4', out_other: '2', out_reason: 'remelt' })])
    expect(result.status).toBe(200)
    expect(result.body).toMatchObject({ date: DAY, updated_by: 'Budi' })
    expect(found(result, id).entry).toEqual({ in: '36.3', returned: '1', out: '4', out_other: '2', out_reason: 'remelt', in_is_auto: false, version: 1 })
    expect(found(result, other).entry).toBeNull()
    const zero = { product_id: id, in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }
    expect([...(await log())]).toEqual([{
      actor_id: workerId, action: 'day.saved', entity: 'work_day',
      before: { work_date: DAY, entries: [zero] },
      after: { work_date: DAY, entries: [{ ...zero, in: '36.3', returned: '1', out: '4', out_other: '2', out_reason: 'remelt' }], confirmed: [] },
    }])
  })

  it('правка увеличивает версию; очистка пишет нули, строка остаётся', async () => {
    const id = await insertProduct()
    await save([entry(id, { in: '5' })])
    expect(found(await save([entry(id, { version: 1, in: '7' })]), id).entry).toMatchObject({ in: '7', version: 2 })
    expect((await save([entry(id, { version: 2 })])).status).toBe(200)
    expect([...(await stored(id))]).toEqual([{ qty_in: 0, qty_out: 0, in_is_auto: false, version: 3, updated_by: workerId }])
  })

  it('повтор того же запроса после потерянного ответа: сохранено один раз, конфликта нет', async () => {
    const id = await insertProduct()
    const entries = [entry(id, { in: '5' })]
    await save(entries)
    expect((await save(entries)).status).toBe(200)
    expect((await stored(id))[0]).toMatchObject({ version: 1 })
    expect(await log()).toHaveLength(1)
  })

  it('пустое сохранение день не создаёт', async () => {
    const id = await insertProduct()
    expect((await save([entry(id)])).status).toBe(200)
    expect(await admin`select 1 from app.work_days`).toHaveLength(0)
  })

  it('чужая правка: названа только она, ничего не сохранено', async () => {
    const [a, b] = [await insertProduct(), await insertProduct({ name: 'B' })]
    await save([entry(a, { in: '5' })], { user: boss })
    expect(await save([entry(a, { in: '6' }), entry(b, { in: '1' })])).toEqual(rejected(409, 'VERSION_CONFLICT', [{ product_id: a, code: 'VERSION_CONFLICT' }]))
    expect(await stored(b)).toHaveLength(0)
  })

  it('неизвестная и скрытая без записи — позиции нет', async () => {
    const hidden = await insertProduct({ status: 'hidden' })
    const unknown = randomUUID()
    const result = await save([entry(hidden, { in: '1' }), entry(unknown, { in: '1' })])
    expect(result).toMatchObject({ status: 404, body: { error: { code: 'PRODUCT_NOT_FOUND' } } })
    expect(result.body.error.items.map((item: any) => item.product_id).sort()).toEqual([hidden, unknown].sort())
  })

  it('у скрытой с записью правка не может изменить остаток', async () => {
    const hidden = await insertProduct({ status: 'hidden' })
    await insertEntry({ product_id: hidden, work_date: DAY, qty_in: 3, qty_out: 3 })
    expect(await save([entry(hidden, { version: 1, in: '4', out: '3' })], { user: boss }))
      .toEqual(rejected(409, 'PRODUCT_HIDDEN', [{ product_id: hidden, code: 'PRODUCT_HIDDEN' }]))
    expect((await stored(hidden))[0]).toMatchObject({ qty_in: 3, version: 1 })
    expect((await save([entry(hidden, { version: 1, in: '4', out: '4' })])).status).toBe(200)
  })

  it('все неверные позиции названы сразу', async () => {
    const [a, b, c] = [await insertProduct(), await insertProduct({ name: 'B' }), await insertProduct({ name: 'C' })]
    const result = await save([entry(a, { in: '1', returned: '2' }), entry(b, { in: '1' }), entry(c, { out: '1', out_other: '1' })])
    expect(result).toEqual(rejected(400, 'INVALID_PARTS', [{ product_id: a, code: 'INVALID_PARTS' }, { product_id: c, code: 'INVALID_PARTS' }]))
  })

  it('на печать отдают только рулоны', async () => {
    const [size, roll] = [await insertSize('10X20'), await insertRoll('10X0.3')]
    const change = { in: '5', out: '2', out_other: '2', out_reason: 'sablon' }
    expect(await save([entry(size, change)])).toEqual(rejected(400, 'INVALID_PARTS', [{ product_id: size, code: 'INVALID_PARTS' }]))
    expect((await save([entry(roll, change)])).status).toBe(200)
  })

  it('неверные запросы и закрытые дни', async () => {
    const id = await insertProduct()
    expect((await save([entry(id, { in: '1,5' })])).body.error.code).toBe('INVALID_QUANTITY')
    expect((await save([entry(id, { in: '1' }), entry(id, { in: '2' })])).body.error.code).toBe('VALIDATION_FAILED')
    expect((await save([])).body.error.code).toBe('VALIDATION_FAILED')
    expect((await save([entry(id, { in: '1' })], { date: '2026-03-03' })).body.error.code).toBe('DAY_CLOSED')
    expect((await save([entry(id, { in: '1' })], { date: '2026-03-11', user: boss })).body.error.code).toBe('DATE_IN_FUTURE')
    expect((await save([entry(id, { in: '1' })], { date: '2025-01-01', user: boss })).status).toBe(200)
  })

  it('журнал не записался — день не сохранён', async () => {
    const id = await insertProduct()
    await admin`revoke insert on app.audit_log from plastic_api`
    try {
      expect((await save([entry(id, { in: '1' })])).status).toBe(500)
    } finally {
      await admin`grant insert on app.audit_log to plastic_api`
    }
    expect(await stored(id)).toHaveLength(0)
  })
})

describe('приход PP PACK', () => {
  let pack: string
  let first: string
  let second: string
  beforeEach(async () => {
    pack = await insertProduct({ name: 'PP PACK', is_pp_pack: true })
    first = await insertSize('10X20 L')
    second = await insertSize('12X25 L')
  })

  it('сумма размеров L, другие размеры не входят; в журнале отмечен расчёт', async () => {
    const plain = await insertSize('10X20')
    const result = await save([entry(first, { in: '10' }), entry(second, { in: '5.5' }), entry(plain, { in: '100' })])
    expect(found(result, pack).entry).toMatchObject({ in: '15.5', in_is_auto: true, version: 0 })
    const entries = (await log())[0]!.after.entries
    expect(entries.find((item: any) => item.product_id === pack)).toMatchObject({ in: '15.5', in_is_auto: true })
    expect(found(await save([entry(first, { version: 1, in: '4' })]), pack).entry).toMatchObject({ in: '9.5' })
  })

  it('пересчёт системы не мешает тому, кто в это время вносит расход', async () => {
    await save([entry(first, { in: '10' })])
    await save([entry(pack, { out: '1', in_is_auto: true })])
    await save([entry(second, { in: '5' })])
    expect(found(await save([entry(pack, { version: 1, out: '3', in_is_auto: true })]), pack).entry).toMatchObject({ in: '15', out: '3', version: 2 })
  })

  it('изменённое человеком число не пересчитывается, пока он не вернёт расчёт', async () => {
    await save([entry(first, { in: '10' }), entry(pack, { in: '8' })])
    expect(found(await save([entry(first, { version: 1, in: '20' })]), pack).entry).toMatchObject({ in: '8', in_is_auto: false })
    expect(found(await save([entry(pack, { version: 1, in: '0', in_is_auto: true })]), pack).entry).toMatchObject({ in: '20', in_is_auto: true })
  })

  it('уменьшили размер L, и PP PACK не хватает: названа PP PACK', async () => {
    await save([entry(first, { in: '10' }), entry(pack, { out: '9', in_is_auto: true })])
    expect(await save([entry(first, { version: 1, in: '5' })])).toEqual(
      rejected(409, 'NOT_ENOUGH_STOCK', [{ product_id: pack, code: 'NOT_ENOUGH_STOCK', date: DAY }]),
    )
  })

  it('неверное число у размера L вместе с PP PACK — ошибка этого размера', async () => {
    expect(await save([entry(pack, { out: '1', in_is_auto: true }), entry(first, { in: '1,5' })])).toEqual(
      rejected(400, 'INVALID_QUANTITY', [{ product_id: first, code: 'INVALID_QUANTITY' }]),
    )
  })

  it('у других позиций автоматического прихода не бывает', async () => {
    expect(found(await save([entry(first, { in: '3', in_is_auto: true })]), first).entry).toMatchObject({ in: '3', in_is_auto: false })
  })

  it('двое одновременно вносят разные размеры: входят оба', async () => {
    const results = await Promise.all([save([entry(first, { in: '10' })]), save([entry(second, { in: '5' })], { app: 1, user: boss })])
    expect(results.map((item) => item.status)).toEqual([200, 200])
    expect((await stored(pack))[0]).toMatchObject({ qty_in: 15 })
  })
})

describe('остаток', () => {
  let id: string
  beforeEach(async () => {
    id = await insertProduct()
    await insertEntry({ product_id: id, work_date: '2026-03-07', qty_in: 10 })
  })

  it('работнику нельзя уйти ниже нуля ни в этот день, ни позже', async () => {
    expect(await save([entry(id, { out: '11' })])).toEqual(rejected(409, 'NOT_ENOUGH_STOCK', [{ product_id: id, code: 'NOT_ENOUGH_STOCK', date: DAY }]))
    await insertEntry({ product_id: id, work_date: '2026-03-09', qty_out: 5 })
    expect((await save([entry(id, { out: '6' })], { date: '2026-03-08' })).body.error.items).toEqual([{ product_id: id, code: 'NOT_ENOUGH_STOCK', date: '2026-03-09' }])
  })

  it('дни после следующего пересчёта и сам его день не важны', async () => {
    await insertEntry({ product_id: id, work_date: '2026-03-09', qty_out: 5 })
    await insertCount({ product_id: id, count_date: '2026-03-09', qty: 2 })
    expect((await save([entry(id, { out: '10' })], { date: '2026-03-08' })).status).toBe(200)
  })

  it('администратор подтверждает, подтверждение видно в журнале', async () => {
    const entries = [entry(id, { out: '11' })]
    const issue = { product_id: id, code: 'NOT_ENOUGH_STOCK' }
    expect(await save(entries, { user: boss })).toEqual(rejected(409, 'CONFIRMATION_REQUIRED', [{ ...issue, date: DAY }]))
    expect((await save(entries, { user: boss, confirmed: [issue] })).status).toBe(200)
    expect((await log())[0]!.after.confirmed).toEqual([issue])
  })

  it('подтверждение работника запрет не снимает', async () => {
    expect((await save([entry(id, { out: '11' })], { confirmed: [{ product_id: id, code: 'NOT_ENOUGH_STOCK' }] })).body.error.code).toBe('NOT_ENOUGH_STOCK')
  })

  it('два одновременных расхода не уводят остаток ниже нуля', async () => {
    const results = await Promise.all([
      save([entry(id, { out: '6' })]), save([entry(id, { out: '6' })], { app: 1, date: '2026-03-09' }),
    ])
    expect(results.map((item) => item.status).sort()).toEqual([200, 409])
  })
})

describe('предупреждения', () => {
  it('необычно большое число сохраняется после подтверждения именно этой колонки', async () => {
    const id = await insertProduct()
    const large = { product_id: id, code: 'UNUSUALLY_LARGE', column: 'in' }
    const entries = [entry(id, { in: '5001' })]
    expect(await save(entries)).toEqual(rejected(409, 'CONFIRMATION_REQUIRED', [large]))
    expect((await save(entries, { confirmed: [{ ...large, column: 'out' }] })).status).toBe(409)
    expect((await save(entries, { confirmed: [large, { product_id: id, code: 'UNUSUAL_COLUMN', column: 'in' }] })).status).toBe(200)
    expect((await log())[0]!.after.confirmed).toEqual([large])
  })
})
