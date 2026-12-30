import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertCount, insertEntry, insertMember, insertProduct, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const TODAY = '2026-03-10'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null }, today: () => TODAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
let ids: Record<'biji' | 'sizeL' | 'size' | 'pack', string>
beforeEach(async () => {
  await resetDb()
  await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
  ids = { biji: await insertProduct({ name: 'BIJI' }), pack: await insertProduct({ name: 'PP PACK', is_pp_pack: true }), sizeL: await insertSize('10X20 L'), size: await insertSize('10X20') }
})

async function call(method: string, path: string, user = boss, body?: object) {
  const response = await app.request(path, {
    method, headers: { authorization: `Bearer ${await token(user)}`, 'content-type': 'application/json' }, ...(body && { body: JSON.stringify(body) }),
  })
  return { status: response.status, body: (await response.json()) as any }
}
const read = async (path: string) => {
  const { status, body } = await call('GET', path)
  expect(status).toBe(200)
  return body
}
const entry = (product_id: string, change: Record<string, unknown> = {}) =>
  ({ product_id, version: 0, in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false, ...change })
/** Сохраняет день, подтверждая всё, о чём спросит система. */
async function save(entries: object[], { date = TODAY, user = boss } = {}) {
  const send = (confirmed: object[]) => call('PATCH', `/v1/days/${date}`, user, { entries, confirmed })
  let result = await send([])
  if (result.body.error?.code === 'CONFIRMATION_REQUIRED') result = await send(result.body.error.items.map(({ product_id, code, column }: any) => ({ product_id, code, ...(column && { column }) })))
  expect(result.status).toBe(200)
}
const MARCH = 'from=2026-03-01&to=2026-03-10'
const changes = (query = '', period = MARCH) => read(`/v1/reports/changes?${period}${query}`)
const brief = (body: any) => body.items.map((item: any) => [item.date, item.product.name, item.reasons.map((reason: any) => reason.code).join()])

describe('необычные операции', () => {
  it('две причины у одной позиции — одна строка с датой, автором, единицей и «было — стало»', async () => {
    // Минус подтверждает администратор, большое число — тоже он.
    await save([entry(ids.biji, { out: '6000' }), entry(ids.size, { in: '5' })], { date: '2026-03-04' })
    const body = await changes()
    expect(body).toEqual({
      total: 1, next_cursor: null, products: [{ id: ids.biji, name: 'BIJI' }],
      items: [{
        id: expect.stringMatching(/^\d+-1$/), date: '2026-03-04', at: expect.stringMatching(/Z$/), by: { name: 'Dewi', role: 'admin' },
        product: { id: ids.biji, name: 'BIJI', unit: 'kg', kind: 'raw' },
        reasons: [{ code: 'NOT_ENOUGH_STOCK', column: null }, { code: 'UNUSUALLY_LARGE', column: 'out' }],
        before: { in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }, after: { in: '0', returned: '0', out: '6000', out_other: '0', out_reason: null, in_is_auto: false },
      }],
    })
    expect(JSON.stringify(body)).not.toContain('example.com')
  })

  it('исправленное число остаётся в списке, а второе сохранение — отдельная строка; новые первыми', async () => {
    await save([entry(ids.biji, { in: '6000' })], { user: worker })
    await save([entry(ids.biji, { version: 1, in: '60' })], { user: worker })
    await save([entry(ids.biji, { version: 2, in: '7000' })])
    const { items, total } = await changes()
    expect(items.map((item: any) => [item.before.in, item.after.in, item.by.name])).toEqual([['60', '7000', 'Dewi'], ['0', '6000', 'Budi']])
    expect(total).toBe(2)
  })

  it('выбор — по рабочей дате, даже если правили задним числом', async () => {
    await save([entry(ids.biji, { in: '6000' })], { date: '2026-02-27' })
    expect((await changes()).total).toBe(0)
    expect((await changes('', 'from=2026-02-27&to=2026-02-27')).total).toBe(1)
  })

  it('PP PACK: только приход, который человек поставил или изменил сам', async () => {
    const pack = (change: Record<string, unknown>) => entry(ids.pack, change)
    await save([entry(ids.sizeL, { in: '20' })])
    expect((await changes()).total).toBe(0)
    // Расход при автоматическом приходе — не правка прихода.
    await save([pack({ out: '5', in_is_auto: true })])
    expect((await changes()).total).toBe(0)
    await save([pack({ version: 1, in: '20', out: '5' })])
    await save([pack({ version: 2, in: '25', out: '5' })])
    // Приход прежний, меняется только расход.
    await save([pack({ version: 3, in: '25', out: '6' })])
    await save([pack({ version: 4, out: '6', in_is_auto: true })])
    const { items } = await changes('&reason=PP_PACK_EDITED')
    expect(items.map((item: any) => [item.before.in, item.after.in, item.before.in_is_auto])).toEqual([['20', '25', false], ['20', '20', true]])
    expect(items[0].reasons).toEqual([{ code: 'PP_PACK_EDITED', column: null }])
  })

  it('старая запись журнала без колонки: ничего не выдумываем', async () => {
    await save([entry(ids.biji, { in: '6000' })])
    await admin`update app.audit_log set after = jsonb_set(after, '{confirmed}', ${admin.json([{ product_id: ids.biji, code: 'UNUSUALLY_LARGE' }])}) where action = 'day.saved'`
    expect((await changes()).items[0].reasons).toEqual([{ code: 'UNUSUALLY_LARGE', column: null }])
  })

  it('фильтры и страницы: ничего не теряется и не повторяется, итог — до страниц', async () => {
    const many = await Promise.all(Array.from({ length: 24 }, (_, index) => insertProduct({ name: `P${String(index).padStart(2, '0')}` })))
    await save(many.map((id) => entry(id, { in: '6000' })), { date: '2026-03-02' })
    await save([entry(ids.biji, { out: '1' })], { date: '2026-03-03' })
    const first = await changes()
    expect([first.items.length, first.total, first.products.length]).toEqual([20, 25, 25])
    // Между страницами появилась ещё одна запись: вторая страница не сдвигается.
    await save([entry(ids.biji, { in: '7000' })], { date: '2026-03-05' })
    const second = await changes(`&cursor=${first.next_cursor}`)
    expect([second.items.length, second.next_cursor]).toEqual([5, null])
    const names = brief(first).concat(brief(second)).map(([, name]: string[]) => name)
    expect(names).toEqual(['BIJI', ...many.map((_, index) => `P${String(index).padStart(2, '0')}`)])
    expect((await read(`/v1/reports/review?${MARCH}`)).changes).toBe(26)
    expect(brief(await changes(`&product_id=${ids.biji}&reason=NOT_ENOUGH_STOCK`))).toEqual([['2026-03-03', 'BIJI', 'NOT_ENOUGH_STOCK']])
    expect(await changes('&reason=UNUSUAL_COLUMN')).toMatchObject({ total: 0, items: [], next_cursor: null })
  })
})

describe('сводка', () => {
  const review = (period = MARCH) => read(`/v1/reports/review?${period}`)
  it('дни: частичный, пустой, пропущенный; без сегодняшнего и дат до начала учёта', async () => {
    await insertEntry({ product_id: ids.size, work_date: '2026-03-05', qty_in: 5 })
    for (const id of [ids.size, ids.biji]) await insertEntry({ product_id: id, work_date: '2026-03-06', qty_in: 5 })
    await insertEntry({ product_id: ids.biji, work_date: '2026-03-07', qty_in: 5 })
    await insertEntry({ product_id: ids.biji, work_date: '2026-03-08', qty_in: 0 })
    // Автоматический приход PP PACK не делает день полным.
    await insertEntry({ product_id: ids.sizeL, work_date: '2026-03-09', qty_in: 5 })
    await insertEntry({ product_id: ids.pack, work_date: '2026-03-09', qty_in: 5, in_is_auto: true })
    expect((await review()).days).toEqual([
      { date: '2026-03-09', status: 'partial', missing: ['jenis'], stages: [] }, { date: '2026-03-08', status: 'empty', missing: ['lem', 'jenis'], stages: [] }, { date: '2026-03-07', status: 'partial', missing: ['lem'], stages: [] }, { date: '2026-03-05', status: 'partial', missing: ['jenis'], stages: [] },
    ])
    expect((await review('from=2026-02-01&to=2026-03-04')).days).toEqual([])
  })
  it('сырьё: меньше семи дней и минус; ноль без расхода, скрытое и готовое не считаются', async () => {
    const stock = async (name: string, qty: number, used: number, values = {}) => {
      const id = await insertProduct({ name, ...values })
      await insertCount({ product_id: id, count_date: '2026-03-01', qty: qty + used })
      if (used > 0) await insertEntry({ product_id: id, work_date: '2026-03-02', qty_out: used })
    }
    await stock('MASIH 2 HARI', 20, 300)
    await stock('PAS 7 HARI', 70, 300)
    await stock('NOL', 0, 0)
    await stock('TERSEMBUNYI', 1, 300, { status: 'hidden' })
    await stock('JADI', 1, 300, { kind: 'finished' })
    await insertEntry({ product_id: ids.biji, work_date: '2026-01-02', qty_out: 5 })
    // BIJI ушла в минус давно, расхода за 30 дней нет.
    expect((await review()).low).toBe(2)
    // На прошлую дату — остаток той даты.
    expect((await review('from=2026-02-01&to=2026-02-28')).low).toBe(1)
  })
})

it('работнику закрыто, неверные параметры отклоняются', async () => {
  for (const path of [`review?${MARCH}`, `changes?${MARCH}`]) expect((await call('GET', `/v1/reports/${path}`, worker)).status).toBe(403)
  for (const query of ['&reason=LOSS', '&cursor=1', '&product_id=1']) expect((await call('GET', `/v1/reports/changes?${MARCH}${query}`)).status).toBe(400)
  expect((await call('GET', '/v1/reports/review?from=2026-03-01&to=2026-03-11')).body.error.code).toBe('DATE_IN_FUTURE')
})
