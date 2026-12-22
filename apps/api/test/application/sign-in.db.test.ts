import { randomUUID } from 'node:crypto'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { insertMember, resetDb } from '../db/helpers.ts'
import { auditRows, closeAll, code, identityOf, memberRow, racing, scenarios, signIn } from './setup.ts'

const accessToken = 'token'
const user = randomUUID()
let budi: string
beforeEach(async () => {
  await resetDb()
  budi = await insertMember({ email: 'Budi.S@gmail.com', normalized: 'budis@gmail.com' })
})
afterAll(closeAll)

it('первый вход привязывает аккаунт', async () => {
  const me = await signIn(identityOf({ authUserId: user, email: 'budis@gmail.com' }))({ authUserId: user, accessToken })
  expect(me).toMatchObject({ id: budi, hasSignedIn: true, version: 1 })
  expect(await auditRows()).toEqual([{
    actor_kind: 'member', actor_id: budi, action: 'member.linked', entity: 'member', entity_id: budi,
    before: { linked: false }, after: { linked: true },
  }])
})

it('следующий вход не спрашивает Supabase повторно', async () => {
  await signIn(identityOf({ authUserId: user, email: 'budis@gmail.com' }))({ authUserId: user, accessToken })
  const getGoogleIdentity = vi.fn(async () => null)
  expect(await signIn({ getGoogleIdentity })({ authUserId: user, accessToken })).toMatchObject({ id: budi })
  expect(getGoogleIdentity).not.toHaveBeenCalled()
})

it('параллельный первый вход: ответы одинаковы, привязка одна', async () => {
  const identity = identityOf({ authUserId: user, email: 'budis@gmail.com' })
  const [one, two] = racing('findByNormalizedEmail')
  const [a, b] = await Promise.all([
    signIn(identity, one)({ authUserId: user, accessToken }),
    signIn(identity, two)({ authUserId: user, accessToken }),
  ])
  expect(a).toEqual(b)
  expect(await auditRows()).toHaveLength(1)
})

it.each([
  ['Google не подтвердил email', null],
  ['email не из списка', { authUserId: user, email: 'stranger@gmail.com' }],
  ['email некорректный', { authUserId: user, email: '' }],
  ['Supabase вернул другого пользователя', { authUserId: randomUUID(), email: 'budis@gmail.com' }],
])('первый вход, %s: отказ', async (_name, identity) => {
  await expect(signIn(identityOf(identity))({ authUserId: user, accessToken })).rejects.toMatchObject(code('ACCESS_NOT_ALLOWED'))
  expect(await memberRow(budi)).toMatchObject({ auth_user_id: null })
  expect(await auditRows()).toEqual([])
})

it('заблокированного не привязывает', async () => {
  const joko = await insertMember({ email: 'joko@example.com', status: 'blocked' })
  await expect(signIn(identityOf({ authUserId: user, email: 'joko@example.com' }))({ authUserId: user, accessToken })).rejects.toMatchObject(
    code('ACCESS_NOT_ALLOWED'),
  )
  expect(await memberRow(joko)).toMatchObject({ auth_user_id: null })
})

it('запись другого аккаунта не перехватывается', async () => {
  const owner = randomUUID()
  const sari = await insertMember({ email: 'sari@example.com', authUserId: owner })
  await expect(signIn(identityOf({ authUserId: user, email: 'sari@example.com' }))({ authUserId: user, accessToken })).rejects.toMatchObject(
    code('ACCESS_NOT_ALLOWED'),
  )
  expect(await memberRow(sari)).toMatchObject({ auth_user_id: owner })
})

it('заблокированный с привязанным аккаунтом получает отказ', async () => {
  await insertMember({ email: 'joko@example.com', status: 'blocked', authUserId: user })
  await expect(signIn(identityOf(null))({ authUserId: user, accessToken })).rejects.toMatchObject(code('ACCESS_NOT_ALLOWED'))
})

it('смена языка не меняет версию и не пишет журнал', async () => {
  expect(await scenarios().changeLocale(budi, 'en')).toMatchObject({ locale: 'en', version: 1 })
  expect(await memberRow(budi)).toMatchObject({ locale: 'en', version: 1 })
  expect(await auditRows()).toEqual([])
})

it('список отсортирован по имени', async () => {
  await insertMember({ email: 'a@example.com', fullName: 'agus' })
  await insertMember({ email: 'z@example.com', fullName: 'Zaki' })
  expect((await scenarios().list()).map((m) => m.fullName)).toEqual(['agus', 'Test Person', 'Zaki'])
})
