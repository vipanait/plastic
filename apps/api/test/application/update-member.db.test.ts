import { afterAll, beforeEach, expect, it } from 'vitest'
import type { UnitOfWork } from '../../src/application/access/ports.ts'
import { admin, insertMember, resetDb } from '../db/helpers.ts'
import { auditRows, closeAll, code, memberRow, otherUow, racing, scenarios, uow } from './setup.ts'

let boss: string
let budi: string
beforeEach(async () => {
  await resetDb()
  boss = await insertMember({ email: 'boss@example.com', role: 'admin' })
  budi = await insertMember({ email: 'budi@example.com', fullName: 'Budi' })
})
afterAll(closeAll)

it('меняет роль, имя и статус, увеличивает версию, пишет журнал', async () => {
  const updated = await scenarios().update(boss, { id: budi, version: 1, role: 'admin', status: 'blocked', fullName: ' Budi S ' })
  expect(updated).toMatchObject({ id: budi, role: 'admin', status: 'blocked', fullName: 'Budi S', version: 2 })
  expect(await memberRow(budi)).toMatchObject({ role: 'admin', status: 'blocked', full_name: 'Budi S', version: 2 })
  expect(await auditRows()).toEqual([{
    actor_kind: 'member', actor_id: boss, action: 'member.updated', entity: 'member', entity_id: budi,
    before: { full_name: 'Budi', role: 'worker', status: 'active' },
    after: { full_name: 'Budi S', role: 'admin', status: 'blocked' },
  }])
})

it('те же значения: ни новой версии, ни записи в журнале', async () => {
  expect(await scenarios().update(boss, { id: budi, version: 1, role: 'worker', status: 'active', fullName: ' Budi ' })).toMatchObject({ version: 1 })
  expect(await memberRow(budi)).toMatchObject({ version: 1 })
  expect(await auditRows()).toEqual([])
})

it('разблокирует', async () => {
  const joko = await insertMember({ email: 'joko@example.com', status: 'blocked' })
  expect(await scenarios().update(boss, { id: joko, version: 1, status: 'active' })).toMatchObject({ status: 'active' })
})

it('устаревшая версия отклоняется, журнал пуст', async () => {
  await scenarios().update(boss, { id: budi, version: 1, role: 'admin' })
  await expect(scenarios().update(boss, { id: budi, version: 1, fullName: 'Другой' })).rejects.toMatchObject(code('VERSION_CONFLICT'))
  expect(await memberRow(budi)).toMatchObject({ role: 'admin', version: 2 })
  expect(await auditRows()).toHaveLength(1)
})

it('две одновременные правки одной версии: проходит одна', async () => {
  const results = await Promise.allSettled([
    scenarios().update(boss, { id: budi, version: 1, fullName: 'Первый' }),
    scenarios(otherUow).update(boss, { id: budi, version: 1, fullName: 'Второй' }),
  ])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: code('VERSION_CONFLICT') })
})

it('неизвестный id', async () => {
  await expect(
    scenarios().update(boss, { id: '00000000-0000-4000-8000-000000000001', version: 1, fullName: 'X' }),
  ).rejects.toMatchObject(code('MEMBER_NOT_FOUND'))
})

it.each([{ role: 'worker' }, { status: 'blocked' }] as const)('себе нельзя: %o', async (change) => {
  await insertMember({ email: 'second@example.com', role: 'admin' })
  await expect(scenarios().update(boss, { id: boss, version: 1, ...change })).rejects.toMatchObject(code('CANNOT_CHANGE_SELF'))
  expect(await memberRow(boss)).toMatchObject({ role: 'admin', status: 'active', version: 1 })
})

it('своё имя менять можно', async () => {
  expect(await scenarios().update(boss, { id: boss, version: 1, fullName: 'Boss' })).toMatchObject({ fullName: 'Boss' })
})

it.each([
  ['понижен', "update app.members set role = 'worker' where id = $1"],
  ['заблокирован', "update app.members set status = 'blocked' where id = $1"],
])('автор уже %s: правка не проходит', async (_name, query) => {
  await insertMember({ email: 'second@example.com', role: 'admin' })
  await admin.unsafe(query, [boss])
  for (const change of [{ role: 'admin' }, { fullName: 'X' }] as const)
    await expect(scenarios().update(boss, { id: budi, version: 1, ...change })).rejects.toMatchObject(code('FORBIDDEN'))
})

it('ошибка записи журнала откатывает изменение', async () => {
  const broken: UnitOfWork = {
    run: (work) => uow.run((tx) => work({ ...tx, audit: { record: () => Promise.reject(new Error('журнал недоступен')) } })),
  }
  await expect(scenarios(broken).update(boss, { id: budi, version: 1, role: 'admin' })).rejects.toThrowError('журнал недоступен')
  expect(await memberRow(budi)).toMatchObject({ role: 'worker', version: 1 })
})

it.each([{ role: 'worker' }, { status: 'blocked' }] as const)(
  'два администратора одновременно убирают друг друга (%o): остаётся один',
  async (change) => {
    const other = await insertMember({ email: 'second@example.com', role: 'admin' })
    const [one, two] = racing('lockActiveAdmins')
    const results = await Promise.allSettled([
      scenarios(one).update(boss, { id: other, version: 1, ...change }),
      scenarios(two).update(other, { id: boss, version: 1, ...change }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    // Именно отказ в правах, а не ошибка взаимной блокировки в базе.
    expect(results.find((r) => r.status === 'rejected')).toMatchObject({ reason: code('FORBIDDEN') })
    const [row] = await admin`select count(*)::int as n from app.members where role = 'admin' and status = 'active'`
    expect(row!.n).toBe(1)
  },
)
