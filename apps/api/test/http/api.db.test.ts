import { randomUUID } from 'node:crypto'
import { createLocalJWKSet } from 'jose'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/composition.ts'
import { createTokenVerifier } from '../../src/infrastructure/auth/token-verifier.ts'
import { createDb } from '../../src/infrastructure/db/client.ts'
import { declaredRoutes } from '../../src/presentation/route.ts'
import { admin, apiUrl, insertCount, insertMember, insertProduct, resetDb } from '../db/helpers.ts'
import { issuer, jwks, token } from './tokens.ts'

const db = createDb(apiUrl)
let googleEmail: string | null = null
const app = buildApp({
  db,
  tokens: createTokenVerifier({ issuer, keys: createLocalJWKSet(jwks) }),
  identity: { getGoogleIdentity: async () => (googleEmail ? { authUserId: stranger, email: googleEmail } : null) },
  today: () => '2026-03-10', log: () => {},
})
afterAll(() => Promise.all([db.$client.end(), admin.end()]))

const users = { worker: randomUUID(), admin: randomUUID(), blocked: randomUUID() }
const stranger = randomUUID()
let ids: Record<keyof typeof users, string>
let productId: string
let countId: string
beforeEach(async () => {
  googleEmail = null
  await resetDb()
  productId = await insertProduct()
  countId = await insertCount({ product_id: productId, count_date: '2026-03-01', qty: 1 })
  ids = {
    worker: await insertMember({ email: 'worker@example.com', authUserId: users.worker }),
    admin: await insertMember({ email: 'admin@example.com', role: 'admin', authUserId: users.admin }),
    blocked: await insertMember({ email: 'blocked@example.com', role: 'admin', status: 'blocked', authUserId: users.blocked }),
  }
})

async function call(method: string, path: string, user?: string, body?: unknown) {
  const headers: Record<string, string> = {}
  if (user) headers.authorization = `Bearer ${await token(user)}`
  if (body !== undefined) headers['content-type'] = 'application/json'
  const response = await app.request(path, { method, headers, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) })
  return { status: response.status, body: (await response.json()) as any }
}
const failure = (status: number, code: string, fields?: string[]) => ({ status, body: { error: { code, ...(fields ? { fields } : {}) } } })

// Рабочий запрос для каждого закрытого маршрута.
const samples: Record<string, { path: () => string; body?: () => unknown; ok: number }> = {
  'GET /v1/me': { path: () => '/v1/me', ok: 200 },
  'PATCH /v1/me': { path: () => '/v1/me', body: () => ({ locale: 'en' }), ok: 200 },
  'GET /v1/members': { path: () => '/v1/members', ok: 200 },
  'POST /v1/members': { path: () => '/v1/members', body: () => ({ email: 'new@example.com', full_name: 'New', role: 'worker' }), ok: 201 },
  'PATCH /v1/members/:id': { path: () => `/v1/members/${ids.worker}`, body: () => ({ version: 1, role: 'admin' }), ok: 200 },
  'GET /v1/products': { path: () => '/v1/products', ok: 200 },
  'POST /v1/products': { path: () => '/v1/products', body: () => ({ kind: 'lem', name: '10X20' }), ok: 201 },
  'PATCH /v1/products/:id': { path: () => `/v1/products/${productId}`, body: () => ({ version: 1, name: 'BIJI' }), ok: 200 },
  'GET /v1/days': { path: () => '/v1/days', ok: 200 },
  'GET /v1/days/:date': { path: () => '/v1/days/2026-03-10', ok: 200 },
  'PUT /v1/days/:date/stages/:stage': { path: () => '/v1/days/2026-03-10/stages/lem', body: () => ({ mark: 'done' }), ok: 200 },
  'GET /v1/days/:date/history': { path: () => '/v1/days/2026-03-10/history', ok: 200 },
  'GET /v1/reports/day': { path: () => '/v1/reports/day', ok: 200 },
  'GET /v1/reports/totals': { path: () => '/v1/reports/totals?from=2026-03-01&to=2026-03-10', ok: 200 },
  'GET /v1/reports/days': { path: () => '/v1/reports/days?from=2026-03-01&to=2026-03-10&section=lem', ok: 200 },
  'GET /v1/reports/stock': { path: () => '/v1/reports/stock?date=2026-03-10', ok: 200 },
  'GET /v1/reports/changes': { path: () => '/v1/reports/changes?from=2026-03-01&to=2026-03-10', ok: 200 },
  'GET /v1/reports/review': { path: () => '/v1/reports/review?from=2026-03-01&to=2026-03-10', ok: 200 },
  'GET /v1/reports/comparison': { path: () => '/v1/reports/comparison?from=2026-03-01&to=2026-03-10&compare=previous&period=month', ok: 200 },
  'GET /v1/reports/details': { path: () => '/v1/reports/details?from=2026-03-01&to=2026-03-10&metric=closing&group=lem', ok: 200 },
  'GET /v1/stock-counts': { path: () => `/v1/stock-counts?product_id=${productId}&date=2026-03-10`, ok: 200 },
  'POST /v1/stock-counts': { path: () => '/v1/stock-counts', body: () => ({ product_id: productId, date: '2026-03-10', qty: '1', note: null }), ok: 201 },
  'PATCH /v1/stock-counts/:id': { path: () => `/v1/stock-counts/${countId}`, body: () => ({ version: 1, qty: '2', note: null }), ok: 200 },
  'PATCH /v1/days/:date': {
    path: () => '/v1/days/2026-03-10', ok: 200,
    body: () => ({ entries: [{ product_id: productId, version: 0, in: '1', returned: '0', out: '0', out_other: '0', out_reason: null, in_is_auto: false }], confirmed: [] }),
  },
}
const protectedRoutes = [...declaredRoutes(app)].filter(([, access]) => access !== 'public')

it('для каждого закрытого маршрута есть пример', () => {
  expect(Object.keys(samples).sort()).toEqual(protectedRoutes.map(([name]) => name).sort())
})

describe.each(protectedRoutes)('%s', (name, access) => {
  const send = (user?: string) => {
    const sample = samples[name]!
    return call(name.split(' ')[0]!, sample.path(), user, sample.body?.())
  }

  it('без токена 401', async () => expect(await send()).toEqual(failure(401, 'UNAUTHENTICATED')))
  it('человек не из списка 403', async () => expect(await send(stranger)).toEqual(failure(403, 'ACCESS_NOT_ALLOWED')))
  it('заблокированный 403', async () => expect(await send(users.blocked)).toEqual(failure(403, 'ACCESS_NOT_ALLOWED')))

  it.each(['worker', 'admin'] as const)('роль %s', async (role) => {
    const response = await send(users[role])
    if ((access as readonly string[]).includes(role)) expect(response.status).toBe(samples[name]!.ok)
    else expect(response).toEqual(failure(403, 'FORBIDDEN'))
  })
})

it.each(['Bearer', 'Bearer abc', 'Basic abc'])('заголовок «%s»: 401', async (authorization) => {
  expect((await app.request('/v1/me', { headers: { authorization } })).status).toBe(401)
})

it('первый вход по списку привязывает человека', async () => {
  await insertMember({ email: 'new@example.com', fullName: 'New Person' })
  googleEmail = 'new@example.com'
  expect(await call('GET', '/v1/me', stranger)).toEqual({
    status: 200,
    body: { id: expect.any(String), email: 'new@example.com', full_name: 'New Person', role: 'worker', locale: null },
  })
})

it('список отдаёт только нужные поля', async () => {
  const { body } = await call('GET', '/v1/members', users.admin)
  expect(body.members).toHaveLength(3)
  expect(body.members.find((m: any) => m.id === ids.worker)).toEqual({
    id: ids.worker, email: 'worker@example.com', full_name: 'Test Person', role: 'worker', status: 'active', has_signed_in: true, version: 1,
  })
})

it('блокировка действует со следующего запроса', async () => {
  expect((await call('GET', '/v1/me', users.worker)).status).toBe(200)
  await call('PATCH', `/v1/members/${ids.worker}`, users.admin, { version: 1, status: 'blocked' })
  expect(await call('GET', '/v1/me', users.worker)).toEqual(failure(403, 'ACCESS_NOT_ALLOWED'))
})

describe('проверка ввода', () => {
  const add = (body: unknown) => call('POST', '/v1/members', users.admin, body)
  const update = (body: unknown, id = ids.worker) => call('PATCH', `/v1/members/${id}`, users.admin, body)
  const valid = { email: 'new@example.com', full_name: 'New', role: 'worker' }

  it('email менять нельзя', async () => expect(await update({ version: 1, email: 'x@example.com' })).toEqual(failure(400, 'VALIDATION_FAILED', ['email'])))
  it('правка без изменений', async () => expect(await update({ version: 1 })).toMatchObject(failure(400, 'VALIDATION_FAILED')))
  it('правка без версии', async () => expect(await update({ role: 'admin' })).toEqual(failure(400, 'VALIDATION_FAILED', ['version'])))
  it('id не UUID', async () => expect(await update({ version: 1, role: 'admin' }, '1')).toEqual(failure(400, 'VALIDATION_FAILED', ['id'])))
  it('свою роль через /me не поднять', async () =>
    expect(await call('PATCH', '/v1/me', users.worker, { locale: 'en', role: 'admin' })).toEqual(failure(400, 'VALIDATION_FAILED', ['role'])))
  it('неизвестная роль', async () => expect(await add({ ...valid, role: 'owner' })).toEqual(failure(400, 'VALIDATION_FAILED', ['role'])))
  it('некорректный email', async () => expect(await add({ ...valid, email: 'budi' })).toEqual(failure(400, 'INVALID_EMAIL', ['email'])))
  it('пустое имя', async () => expect(await add({ ...valid, full_name: ' ' })).toEqual(failure(400, 'INVALID_NAME', ['full_name'])))
  it('битый JSON', async () => expect(await add('{')).toEqual(failure(400, 'VALIDATION_FAILED')))
  it('тело не JSON', async () =>
    expect((await app.request('/v1/members', { method: 'POST', body: 'x', headers: { authorization: `Bearer ${await token(users.admin)}` } })).status).toBe(400))
})

it.each([
  ['занятый email', 409, 'EMAIL_ALREADY_EXISTS', () => call('POST', '/v1/members', users.admin, { email: 'WORKER@example.com', full_name: 'W', role: 'worker' })],
  ['устаревшая версия', 409, 'VERSION_CONFLICT', () => call('PATCH', `/v1/members/${ids.worker}`, users.admin, { version: 7, role: 'admin' })],
  ['своя роль', 409, 'CANNOT_CHANGE_SELF', () => call('PATCH', `/v1/members/${ids.admin}`, users.admin, { version: 1, role: 'worker' })],
  ['нет такого человека', 404, 'MEMBER_NOT_FOUND', () => call('PATCH', `/v1/members/${randomUUID()}`, users.admin, { version: 1, role: 'admin' })],
])('%s: %i %s', async (_name, status, code, send) => {
  expect(await send()).toMatchObject({ status, body: { error: { code } } })
})
