import { expect, it, vi } from 'vitest'
import { budi, failure, json } from '../../test/site.ts'
import { ApiError, createApi } from './api-client.ts'

function setup(...responses: (Response | Error)[]) {
  const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    const next = responses.shift()
    if (!next) throw new Error('лишний запрос')
    if (next instanceof Error) throw next
    return next
  })
  const refresh = vi.fn(async (): Promise<string | null> => 'new')
  const onAccessLost = vi.fn()
  const api = createApi({ baseUrl: '/api', getToken: async () => 'old', refresh, onAccessLost, fetch })
  const tokens = () => fetch.mock.calls.map(([, init]) => new Headers(init?.headers).get('authorization'))
  return { api, fetch, refresh, onAccessLost, tokens }
}

it('401 → одно обновление токена и один повтор', async () => {
  const { api, tokens, onAccessLost } = setup(failure('UNAUTHENTICATED', 401), json(budi))
  expect(await api.me()).toEqual(budi)
  expect(tokens()).toEqual(['Bearer old', 'Bearer new'])
  expect(onAccessLost).not.toHaveBeenCalled()
})

it('повторный 401 → доступ потерян, третьего запроса нет', async () => {
  const { api, fetch, onAccessLost } = setup(failure('UNAUTHENTICATED', 401), failure('UNAUTHENTICATED', 401))
  await expect(api.me()).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 })
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(onAccessLost.mock.calls).toEqual([['UNAUTHENTICATED']])
})

it('токен не обновился → доступ потерян без повтора', async () => {
  const { api, fetch, refresh, onAccessLost } = setup(failure('UNAUTHENTICATED', 401))
  refresh.mockResolvedValue(null)
  await expect(api.me()).rejects.toMatchObject({ code: 'UNAUTHENTICATED' })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(onAccessLost).toHaveBeenCalledTimes(1)
})

it('обычный отказ не считается потерей доступа, поля передаются', async () => {
  const { api, onAccessLost } = setup(failure('EMAIL_ALREADY_EXISTS', 409, ['email']))
  const error = await api.addMember({ email: 'a@example.com', full_name: 'A', role: 'worker' }).catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ code: 'EMAIL_ALREADY_EXISTS', status: 409, fields: ['email'] })
  expect(onAccessLost).not.toHaveBeenCalled()
})

it('обрыв сети → код NETWORK', async () => {
  await expect(setup(new TypeError('Failed to fetch')).api.me()).rejects.toMatchObject({ code: 'NETWORK', status: 0 })
})

it('ответ не от API, например страница ошибки хостинга → INTERNAL_ERROR', async () => {
  const html = new Response('<html>Bad gateway</html>', { status: 502 })
  await expect(setup(html).api.me()).rejects.toMatchObject({ code: 'INTERNAL_ERROR', status: 502 })
  await expect(setup(new Response('<html></html>')).api.me()).rejects.toMatchObject({ code: 'INTERNAL_ERROR' })
})

it('id подставляется в адрес безопасно, тело уходит в JSON', async () => {
  const { api, fetch } = setup(json({}))
  await api.updateMember('a/../b', { version: 2, role: 'admin' })
  const [url, init] = fetch.mock.calls[0]!
  expect(url).toBe('/api/v1/members/a%2F..%2Fb')
  expect(init).toMatchObject({ method: 'PATCH', body: '{"version":2,"role":"admin"}' })
  expect(new Headers(init!.headers).get('content-type')).toBe('application/json')
})
