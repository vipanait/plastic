import { expect, it, vi } from 'vitest'
import { createSupabaseIdentity } from './supabase-identity.ts'

const id = '11111111-1111-4111-8111-111111111111'
const google = (data: object) => ({ provider: 'google', identity_data: data })
const verified = google({ email: 'budi@example.com', email_verified: true })

function identity(body: unknown, status = 200) {
  const fetch = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json(body, { status }))
  return { fetch, provider: createSupabaseIdentity({ supabaseUrl: 'https://project-ref.supabase.co', publishableKey: 'sb_publishable_x', fetch }) }
}

it('берёт email, подтверждённый Google', async () => {
  const { provider, fetch } = identity({ id, email: 'other@example.com', user_metadata: { email: 'boss@example.com' }, identities: [verified] })
  expect(await provider.getGoogleIdentity('token')).toEqual({ authUserId: id, email: 'budi@example.com' })
  const [url, init] = fetch.mock.calls[0]!
  expect(url).toBe('https://project-ref.supabase.co/auth/v1/user')
  expect(init).toMatchObject({ headers: { authorization: 'Bearer token', apikey: 'sb_publishable_x' }, signal: expect.any(AbortSignal) })
})

it.each([
  ['нет identities', { id, email: 'boss@example.com', user_metadata: { email: 'boss@example.com', email_verified: true } }],
  ['identities null', { id, identities: null }],
  ['другой провайдер', { id, identities: [{ provider: 'email', identity_data: { email: 'boss@example.com', email_verified: true } }] }],
  ['email не подтверждён', { id, identities: [google({ email: 'boss@example.com', email_verified: false })] }],
  ['подтверждение не указано', { id, identities: [google({ email: 'boss@example.com' })] }],
  ['нет email', { id, identities: [google({ email_verified: true })] }],
])('%s: null', async (_name, body) => {
  expect(await identity(body).provider.getGoogleIdentity('token')).toBeNull()
})

it.each([401, 403, 404])('Supabase не признал токен (%i): null', async (status) => {
  expect(await identity({}, status).provider.getGoogleIdentity('token')).toBeNull()
})

it('сбой Supabase — ошибка, а не отказ в доступе', async () => {
  await expect(identity({}, 503).provider.getGoogleIdentity('token')).rejects.toThrowError('503')
})
