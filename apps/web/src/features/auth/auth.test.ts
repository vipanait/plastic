import type { Locale } from '@plastic/contracts'
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import { flushPromises } from '@vue/test-utils'
import { expect, it } from 'vitest'
import { budi, button, click, dewi, failure, json, openSite, text } from '../../../test/site.ts'

it('без входа любая страница ведёт на /login', async () => {
  const site = await openSite({ path: '/users', token: null })
  expect(site.path()).toBe('/login')
  expect(site.calls).toEqual([])
  expect(text()).toContain('Only people added by an administrator have access.')
})

it('повторный 401 → выход и /login, без цикла', async () => {
  const site = await openSite({ api: { 'GET /v1/me': () => failure('UNAUTHENTICATED', 401) } })
  expect(site.path()).toBe('/login')
  expect(site.calls.map((call) => call.token)).toEqual(['old', 'new'])
  expect(site.auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]])
})

it('403 ACCESS_NOT_ALLOWED → выход из Supabase и /denied', async () => {
  const site = await openSite({ api: { 'GET /v1/me': () => failure('ACCESS_NOT_ALLOWED', 403) } })
  expect(site.path()).toBe('/denied')
  expect(site.auth.signOut).toHaveBeenCalledTimes(1)
  expect(site.calls).toHaveLength(1)
  expect(text()).toContain('This account has no access')
})

it('блокировка во время работы: следующий запрос ведёт на /denied', async () => {
  const site = await openSite({ api: { 'PATCH /v1/me': () => failure('ACCESS_NOT_ALLOWED', 403) } })
  expect(site.path()).toBe('/reports')
  await click(button('ID'))
  expect(site.path()).toBe('/denied')
  expect(site.session.me.value).toBeNull()
})

it('нет сети при открытии: ошибка и повтор, а не выход', async () => {
  let online = false
  const site = await openSite({
    path: '/users',
    api: {
      'GET /v1/me': () => (online ? json(budi) : Promise.reject(new TypeError('Failed to fetch'))),
    },
  })
  expect(text()).toContain('Cannot reach the server.')
  expect(site.auth.signOut).not.toHaveBeenCalled()
  online = true
  await click(button('Try again'))
  expect(text()).not.toContain('Cannot reach the server.')
  expect(site.path()).toBe('/days') // роль проверена и после повтора
})

it('нет сети при обновлении токена: ошибка, а не выход', async () => {
  const site = await openSite({ token: null })
  site.auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('offline', 0) })
  site.auth.signOut.mockClear()
  await site.router.push('/')
  await flushPromises()
  expect(text()).toContain('Cannot reach the server.')
  expect(site.auth.signOut).not.toHaveBeenCalled()
})

it.each([
  '/auth/callback?error=server_error&error_description=ACCESS_NOT_ALLOWED',
  '/auth/callback#error=access_denied&error_code=403&error_description=ACCESS_NOT_ALLOWED',
])('%s → /denied, адрес очищен', async (path) => {
  const site = await openSite({ path, token: null })
  expect(site.path()).toBe('/denied')
})

it.each(['/auth/callback?error=access_denied&error_description=User+cancelled', '/auth/callback'])(
  '%s → /login с текстом ошибки',
  async (path) => {
    const site = await openSite({ path, token: null })
    expect(site.path()).toBe('/login')
    expect(text()).toContain('Could not sign in. Try again.')
  },
)

it('код не подошёл → /login с текстом ошибки', async () => {
  const site = await openSite({ token: null })
  site.auth.exchangeCodeForSession.mockResolvedValue({ error: new Error('invalid flow state') })
  await site.router.push('/auth/callback?code=stale')
  await flushPromises()
  expect(site.path()).toBe('/login')
  expect(text()).toContain('Could not sign in. Try again.')
})

it('удачный вход открывает главную, кода в адресе не остаётся', async () => {
  const site = await openSite({ path: '/auth/callback?code=abc', token: null })
  expect(site.auth.exchangeCodeForSession.mock.calls).toEqual([['abc']])
  expect(site.path()).toBe('/reports')
  expect(site.session.me.value).toEqual(dewi)
})

it('worker на /users → дни', async () => {
  const site = await openSite({ path: '/users', api: { 'GET /v1/me': () => json(budi) } })
  expect(site.path()).toBe('/days')
})

it('вошедший, открыв /login, попадает на главную', async () => {
  expect((await openSite({ path: '/login' })).path()).toBe('/reports')
})

it('неизвестный адрес → главная', async () => {
  expect((await openSite({ path: '/nope' })).path()).toBe('/reports')
})

it('вход через Google возвращает на /auth/callback', async () => {
  const site = await openSite({ path: '/login', token: null })
  await click(button('Sign in with Google'))
  expect(site.auth.signInWithOAuth.mock.calls).toEqual([
    [{ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback` } }],
  ])
})

it('«Войти другим аккаунтом» просит Google показать выбор аккаунта', async () => {
  const site = await openSite({ path: '/denied', token: null })
  await click(button('Use another account'))
  expect(site.auth.signInWithOAuth.mock.calls[0]?.[0]).toMatchObject({
    options: { queryParams: { prompt: 'select_account' } },
  })
})

it('до входа сайт на индонезийском, переключатель меняет только экран', async () => {
  const site = await openSite({ path: '/login', token: null, firstVisit: true })
  expect(document.documentElement.lang).toBe('id')
  expect(text()).toContain('Masuk dengan Google')
  await click(button('EN'))
  expect(text()).toContain('Sign in with Google')
  expect(document.documentElement.lang).toBe('en')
  expect(site.calls).toEqual([])
})

it('первый вход на индонезийском, выбранный язык сохраняется и остаётся при следующем входе', async () => {
  let me = { ...dewi, locale: null as Locale | null }
  const api = {
    'GET /v1/me': () => json(me),
    'PATCH /v1/me': ({ body }: { body: unknown }) => json((me = { ...me, ...(body as object) })),
  }
  const site = await openSite({ firstVisit: true, api })
  expect(document.documentElement.lang).toBe('id')
  await click(button('EN'))
  expect(document.documentElement.lang).toBe('en')
  expect(site.calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/v1/me', body: { locale: 'en' } })

  site.page.unmount()
  await openSite({ firstVisit: true, api })
  expect(document.documentElement.lang).toBe('en')
})

it('язык из профиля показывается сразу, выбор после входа сохраняется', async () => {
  const site = await openSite({
    firstVisit: true,
    api: { 'PATCH /v1/me': ({ body }) => json({ ...dewi, ...(body as object) }) },
  })
  expect(document.documentElement.lang).toBe('en')
  await click(button('ID'))
  expect(document.documentElement.lang).toBe('id')
  expect(site.calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/v1/me', body: { locale: 'id' } })
  expect(site.session.me.value?.locale).toBe('id')
})
