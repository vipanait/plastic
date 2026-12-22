import { afterAll, beforeAll, expect, it } from 'vitest'
import { admin, asRole, insertMember, resetDb } from './helpers.ts'

const ALLOWED = {}
const DENIED = { error: { http_code: 403, message: 'ACCESS_NOT_ALLOWED' } }

beforeAll(async () => {
  await resetDb()
  await insertMember({ email: 'budi@example.com' })
  await insertMember({ email: 'Sari.W@gmail.com', normalized: 'sariw@gmail.com' })
  await insertMember({ email: 'joko@example.com', status: 'blocked' })
})
afterAll(() => admin.end())

const callHook = (event: object) =>
  asRole('supabase_auth_admin', async (sql) => {
    const [row] = await sql<{ result: unknown }[]>`select app.before_user_created(${sql.json(event as never)}) as result`
    return row!.result
  })

it.each([
  ['из списка', 'budi@example.com', ALLOWED],
  ['из списка, другой регистр', 'BUDI@example.com', ALLOWED],
  ['из списка, Gmail без точек', 'sariw@gmail.com', ALLOWED],
  ['не из списка', 'stranger@gmail.com', DENIED],
  ['заблокирован', 'joko@example.com', DENIED],
  ['пустой', '', DENIED],
  ['null', null, DENIED],
])('хук, email %s', async (_name, email, expected) => {
  expect(await callHook({ user: { email } })).toEqual(expected)
})

it.each([[{}], [{ user: {} }]])('хук без email в событии %o отказывает', async (event) => {
  expect(await callHook(event)).toEqual(DENIED)
})
