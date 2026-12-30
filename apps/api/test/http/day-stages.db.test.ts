import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { admin, apiUrl, insertEntry, insertMember, insertProduct, insertRoll, insertSize, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const TODAY = '2026-03-10'
const DAY = '2026-03-09'
const db = createDb(apiUrl)
const app = buildApp({
  db, tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }), identity: { getGoogleIdentity: async () => null },
  today: () => TODAY, log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const boss = randomUUID()
const worker = randomUUID()
beforeEach(async () => {
  await resetDb()
  await insertMember({ email: 'boss@example.com', fullName: 'Dewi', role: 'admin', authUserId: boss })
  await insertMember({ email: 'worker@example.com', fullName: 'Budi', authUserId: worker })
})

async function call(method: string, path: string, body?: object, user = worker) {
  const response = await app.request(path, {
    method, headers: { authorization: `Bearer ${await token(user)}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  })
  return { status: response.status, body: (await response.json()) as any }
}
const mark = (stage: string, value: string | null, date = DAY, user = worker) => call('PUT', `/v1/days/${date}/stages/${stage}`, { mark: value }, user)
const listed = async () => (await call('GET', '/v1/days')).body.days[0]
const statuses = (day: any) => Object.fromEntries(Object.entries(day.stages).map(([stage, info]: any) => [stage, info.status]))
const amounts = { in: '0', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false, version: 0 }
const save = (entries: object[]) => call('PATCH', `/v1/days/${DAY}`, { entries, confirmed: [] })

it('отметка создаёт день, видна с именем, повтор ничего не пишет, снятие возвращает «пусто»', async () => {
  const { status, body } = await mark('roll', 'none')
  expect(status).toBe(200)
  expect(body.stages.roll).toEqual({ status: 'none', filled: 0, marked_at: expect.any(String), marked_by: 'Budi' })
  expect(statuses(body)).toEqual({ roll: 'none', sablon: 'empty', lem: 'empty', raw: 'empty', goods: 'empty' })
  expect(await listed()).toMatchObject({ date: DAY, status: 'partial', updated_by: 'Budi' })
  await mark('roll', 'none', DAY, boss)
  expect((await listed()).stages.roll.marked_by).toBe('Budi')
  expect(statuses((await mark('roll', null)).body).roll).toBe('empty')
  expect((await listed()).status).toBe('empty')
  const log = await admin`select action, before, after from app.audit_log where entity = 'work_day' order by id`
  expect(log.map(({ action, before, after }) => [action, before, after])).toEqual([
    ['day.stage_marked', { work_date: DAY, stage: 'roll', mark: null }, { work_date: DAY, stage: 'roll', mark: 'none' }],
    ['day.stage_marked', { work_date: DAY, stage: 'roll', mark: 'none' }, { work_date: DAY, stage: 'roll', mark: null }],
  ])
  // История чисел отметок не показывает и от них не ломается.
  expect((await call('GET', `/v1/days/${DAY}/history`)).body.changes).toEqual([])
})

it('числа видны в своих этапах; рулон на печать виден и в Sablon', async () => {
  const [size, bsLem, bsSablon, printed, roll, plain, ppf, raw, semi, goods, waste] = [
    await insertSize('10X20'), await insertProduct({ name: 'BS PP LEM', kind: 'waste', line: 'pp' }), await insertProduct({ name: 'BS PP SABLON', kind: 'waste', line: 'pp' }),
    await insertProduct({ name: 'HASIL SABLON', kind: 'finished', line: 'pp' }), await insertRoll('10X0.3'), await insertRoll('12X0.3'),
    await insertProduct({ name: 'BIJI PPF', line: 'pp' }), await insertProduct(), await insertProduct({ name: 'PUTIH', kind: 'semi' }),
    await insertProduct({ name: 'JADI', kind: 'finished' }), await insertProduct({ name: 'BS', kind: 'waste' }),
  ]
  await insertEntry({ product_id: roll, work_date: '2026-03-01', qty_in: 100 })
  const income = [size, bsLem, bsSablon, printed, plain, ppf, raw, semi, goods, waste].map((product_id) => ({ ...amounts, product_id, in: '5' }))
  expect((await save([...income, { ...amounts, product_id: roll, out: '30', out_other: '20', out_reason: 'sablon' }])).status).toBe(200)
  const { stages, status } = await listed()
  expect(Object.fromEntries(Object.entries(stages).map(([stage, info]: any) => [stage, info.filled]))).toEqual({ roll: 3, sablon: 3, lem: 2, raw: 2, goods: 2 })
  // Числа есть во всех таблицах, но никто не сказал, что этапы закончены.
  expect(status).toBe('partial')
  for (const stage of ['roll', 'sablon', 'lem', 'raw']) await mark(stage, 'done')
  expect((await listed()).status).toBe('partial')
  await mark('goods', 'done')
  expect((await listed()).status).toBe('full')
})

it('числа после «работы не было» отменяют отметку, «готово» остаётся', async () => {
  const [size, raw] = [await insertSize('10X20'), await insertProduct()]
  await mark('lem', 'none')
  await mark('raw', 'done')
  await save([{ ...amounts, product_id: size, in: '5' }, { ...amounts, product_id: raw, in: '5' }])
  expect(statuses(await listed())).toMatchObject({ lem: 'started', raw: 'done' })
})

it('автоматический приход PP PACK не начинает этап сырья', async () => {
  const size = await insertSize('10X20 L')
  await insertProduct({ name: 'PP PACK', is_pp_pack: true })
  await save([{ ...amounts, product_id: size, in: '5' }])
  expect(statuses(await listed())).toMatchObject({ lem: 'started', raw: 'empty' })
})

it('день из Excel полный без отметок, а «Perlu ditinjau» называет этапы дня с сайта', async () => {
  const [size, raw] = [await insertSize('10X20'), await insertProduct()]
  for (const product_id of [size, raw]) await insertEntry({ product_id, work_date: '2026-03-08', qty_in: 5 })
  await save([{ ...amounts, product_id: size, in: '5' }])
  await mark('lem', 'done')
  await mark('roll', 'none')
  const { body } = await call('GET', '/v1/reports/review?from=2026-03-08&to=2026-03-09', undefined, boss)
  expect(body.days).toEqual([{ date: DAY, status: 'partial', missing: [], stages: ['sablon', 'raw', 'goods'] }])
})

it('права и неверные запросы', async () => {
  expect(await mark('lem', 'done', '2026-03-01')).toEqual({ status: 403, body: { error: { code: 'DAY_CLOSED' } } })
  expect((await mark('lem', 'done', '2026-03-01', boss)).status).toBe(200)
  expect((await mark('lem', 'done', '2026-03-11', boss)).body.error.code).toBe('DATE_IN_FUTURE')
  expect((await mark('oven', 'done')).status).toBe(400)
  expect((await mark('lem', 'maybe')).status).toBe(400)
})

it('две одновременные отметки одного дня сохраняются обе', async () => {
  await Promise.all(['roll', 'sablon', 'lem', 'raw', 'goods'].map((stage) => mark(stage, 'done')))
  expect((await listed()).status).toBe('full')
})

it('краска и растворитель: только расход за день, виден в Sablon и в истории, чужая правка не затирается', async () => {
  const inks = (before: object, after: object) => call('PATCH', `/v1/days/${DAY}`, { entries: [], confirmed: [], inks: { before, after } })
  const none = { ink_kg: '0', thinner_l: '0' }
  const some = { ink_kg: '1.5', thinner_l: '4' }
  const { status, body } = await inks(none, some)
  expect(status).toBe(200)
  expect(body).toMatchObject({ inks: some, stages: { sablon: { status: 'started', filled: 2 } } })
  expect(await listed()).toMatchObject({ status: 'partial', filled: { lem: 0, jenis: 0, roll: 0 } })
  // Повтор того же сохранения проходит, а правка поверх чужой — нет.
  expect((await inks(none, some)).status).toBe(200)
  expect(await inks(none, { ink_kg: '2', thinner_l: '0' })).toEqual({ status: 409, body: { error: { code: 'VERSION_CONFLICT', items: [] } } })
  expect((await inks(some, { ink_kg: '-1', thinner_l: '0' })).status).toBe(400)
  const { changes } = (await call('GET', `/v1/days/${DAY}/history`)).body
  expect(changes).toEqual([{ at: expect.any(String), by: { name: 'Budi', role: 'worker' }, items: [], inks: { before: none, after: some } }])
  // Сохранение позиций краску не трогает.
  await save([{ ...amounts, product_id: await insertProduct(), in: '5' }])
  expect((await call('GET', `/v1/days/${DAY}`)).body.inks).toEqual(some)
  expect((await save([])).status).toBe(400)
})

it('рулон только напечатали: «работы не было» в Roll PP остаётся', async () => {
  const roll = await insertRoll('10X0.3')
  await insertEntry({ product_id: roll, work_date: '2026-03-01', qty_in: 100 })
  await mark('roll', 'none')
  await save([{ ...amounts, product_id: roll, out: '20', out_other: '20', out_reason: 'sablon' }])
  expect((await listed()).stages).toMatchObject({ roll: { status: 'none', filled: 0 }, sablon: { status: 'started', filled: 1 } })
  await save([{ ...amounts, product_id: roll, version: 1, out: '30', out_other: '20', out_reason: 'sablon' }])
  expect((await listed()).stages.roll).toEqual({ status: 'started', filled: 1, marked_at: null, marked_by: null })
})
