import { afterAll, beforeEach, expect, it } from 'vitest'
import { insertMember, resetDb } from '../db/helpers.ts'
import { auditRows, by, closeAll, code, otherUow, scenarios, system } from './setup.ts'

let boss: string
beforeEach(async () => {
  await resetDb()
  boss = await insertMember({ email: 'boss@example.com', role: 'admin' })
})
afterAll(closeAll)

it('добавляет человека и пишет журнал', async () => {
  const added = await scenarios().add(by(boss), { email: ' Budi@example.com ', fullName: 'Budi Santoso', role: 'worker' })
  expect(added).toEqual({
    id: expect.any(String), email: 'Budi@example.com', fullName: 'Budi Santoso', role: 'worker', status: 'active',
    hasSignedIn: false, locale: null, version: 1,
  })
  expect(await auditRows()).toEqual([{
    actor_kind: 'member', actor_id: boss, action: 'member.added', entity: 'member', entity_id: added.id, before: null,
    after: { email: 'Budi@example.com', full_name: 'Budi Santoso', role: 'worker', status: 'active' },
  }])
})

it('система добавляет без автора', async () => {
  await scenarios().add(system, { email: 'first@example.com', fullName: 'First', role: 'admin' })
  expect(await auditRows()).toMatchObject([{ actor_kind: 'system', actor_id: null }])
})

it('тот же Gmail с другими точками уже занят', async () => {
  await scenarios().add(by(boss), { email: 'budi.s@gmail.com', fullName: 'Budi', role: 'worker' })
  await expect(scenarios().add(by(boss), { email: 'BudiS+x@gmail.com', fullName: 'Budi', role: 'worker' })).rejects.toMatchObject(
    code('EMAIL_ALREADY_EXISTS'),
  )
  expect(await auditRows()).toHaveLength(1)
})

it('два одновременных добавления одного email дают одну запись', async () => {
  const input = { email: 'budi@example.com', fullName: 'Budi', role: 'worker' } as const
  const results = await Promise.allSettled([scenarios().add(by(boss), input), scenarios(otherUow).add(by(boss), input)])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: code('EMAIL_ALREADY_EXISTS') })
  expect(await scenarios().list()).toHaveLength(2)
  expect(await auditRows()).toHaveLength(1)
})

it.each([
  [{ email: 'budi', fullName: 'Budi' }, 'INVALID_EMAIL'],
  [{ email: 'budi@example.com', fullName: '  ' }, 'INVALID_NAME'],
])('не добавляет %o', async (input, expected) => {
  await expect(scenarios().add(by(boss), { ...input, role: 'worker' })).rejects.toMatchObject(code(expected))
  expect(await auditRows()).toEqual([])
})
