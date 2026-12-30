import { readFile } from 'node:fs/promises'
import { expect, it, vi } from 'vitest'
import { type AppDeps, createApp, openApiDocument } from './app.ts'
import { assertAllDeclared, declaredRoutes } from './route.ts'

const unused = () => Promise.reject(new Error('не должно вызываться'))
const member = {
  id: '11111111-1111-4111-8111-111111111111', email: 'boss@example.com', fullName: 'Boss', role: 'admin', status: 'active',
  hasSignedIn: true, locale: null, version: 1,
} as const
const deps = (overrides: Partial<AppDeps> = {}): AppDeps => ({
  tokens: { verify: async () => 'user' },
  getCurrentMember: async () => member,
  listMembers: unused, addMember: unused, updateMember: unused, changeLocale: unused,
  listProducts: unused, addProduct: unused, updateProduct: unused, listDays: unused, getDay: unused, saveDay: unused, markStage: unused, dayHistory: unused,
  getStockCount: unused, addStockCount: unused, changeStockCount: unused,
  getDayReport: unused, getTotals: unused, getReportDays: unused, getReportDetails: unused, getComparison: unused, getReview: unused, getChanges: unused, getStock: unused,
  pingDb: async () => {},
  log: () => {},
  ...overrides,
})
const auth = { headers: { authorization: 'Bearer secret-token' } }

it('роли маршрутов совпадают со спецификацией', () => {
  const all = ['worker', 'admin']
  expect(Object.fromEntries(declaredRoutes(createApp(deps())))).toEqual({
    'GET /v1/health': 'public',
    'GET /v1/health/db': 'public',
    'GET /v1/me': all,
    'PATCH /v1/me': all,
    'GET /v1/members': ['admin'],
    'POST /v1/members': ['admin'],
    'PATCH /v1/members/:id': ['admin'],
    'GET /v1/reports/day': ['admin'],
    'GET /v1/reports/totals': ['admin'],
    'GET /v1/reports/days': ['admin'],
    'GET /v1/reports/details': ['admin'],
    'GET /v1/reports/comparison': ['admin'],
    'GET /v1/reports/review': ['admin'],
    'GET /v1/reports/changes': ['admin'],
    'GET /v1/reports/stock': ['admin'],
    'GET /v1/stock-counts': ['admin'],
    'POST /v1/stock-counts': ['admin'],
    'PATCH /v1/stock-counts/:id': ['admin'],
    'GET /v1/products': ['admin'],
    'POST /v1/products': ['admin'],
    'PATCH /v1/products/:id': ['admin'],
    'GET /v1/days': all,
    'GET /v1/days/:date': all,
    'PATCH /v1/days/:date': all,
    'PUT /v1/days/:date/stages/:stage': all,
    'GET /v1/days/:date/history': all,
  })
})

it('маршрут без указанных ролей не проходит проверку', () => {
  const app = createApp(deps())
  expect(() => assertAllDeclared(app)).not.toThrow()
  app.get('/v1/secret', (c) => c.text('открыто'))
  expect(() => assertAllDeclared(app)).toThrowError('GET /v1/secret')
})

it('health открыт и не раскрывает сведений', async () => {
  const response = await createApp(deps({ tokens: { verify: unused } })).request('/v1/health')
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ status: 'ok' })
})

it('health/db: база не отвечает — 500 без подробностей', async () => {
  const log = vi.fn()
  const app = createApp(deps({ log, pingDb: () => Promise.reject(new Error('connect 10.0.0.1')) }))
  const response = await app.request('/v1/health/db')
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: { code: 'INTERNAL_ERROR' } })
  expect(log).toHaveBeenCalledOnce()
})

it('неизвестный адрес: 404 с кодом', async () => {
  const response = await createApp(deps()).request('/v1/nope')
  expect(response.status).toBe(404)
  expect(await response.json()).toEqual({ error: { code: 'NOT_FOUND' } })
})

it('ответы не кешируются', async () => {
  expect((await createApp(deps()).request('/v1/me', auth)).headers.get('cache-control')).toBe('no-store')
})

it('внутренняя ошибка не раскрывает подробностей, в логе нет токена и email', async () => {
  const log = vi.fn()
  const failure = new Error('Failed query: select … params: boss@example.com')
  failure.name = 'DrizzleQueryError'
  failure.cause = Object.assign(new Error('Key (email)=(boss@example.com)'), { code: '08006' })
  const response = await createApp(deps({ listMembers: () => Promise.reject(failure), log })).request('/v1/members', auth)
  expect(response.status).toBe(500)
  expect(await response.json()).toEqual({ error: { code: 'INTERNAL_ERROR' } })
  expect(log).toHaveBeenCalledOnce()
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', path: '/v1/members', error: 'DrizzleQueryError', code: '08006' }))
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/boss@example\.com|secret-token/)
})

it('openapi.json совпадает с кодом', async () => {
  const saved = JSON.parse(await readFile(new URL('../../openapi.json', import.meta.url), 'utf8'))
  expect(saved).toEqual(JSON.parse(JSON.stringify(openApiDocument(createApp(deps())))))
})

it('app.all() тоже не даёт добавить маршрут без ролей', () => {
  const app = createApp(deps())
  app.all('/v1/secret', (c) => c.text('секрет'))
  expect(() => assertAllDeclared(app)).toThrowError('ALL /v1/secret')
})

it.each([
  ['ошибка подключения к базе', Object.assign(new Error('secret'), { code: 'XX000' })],
  ['ошибка запроса', new Error('secret', { cause: Object.assign(new Error('secret'), { code: 'XX000' }) })],
])('%s: код попадает в лог, текст нет', async (_, error) => {
  const log = vi.fn()
  const app = createApp(deps({ log, getCurrentMember: () => Promise.reject(error) }))
  expect((await app.request('/v1/me', auth)).status).toBe(500)
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ code: 'XX000' }))
  expect(JSON.stringify(log.mock.calls)).not.toContain('secret')
})
