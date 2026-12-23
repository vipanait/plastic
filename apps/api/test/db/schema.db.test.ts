import { afterAll, beforeEach, expect, it } from 'vitest'
import cases from '../../../../packages/domain/test-data/normalize-email.json' with { type: 'json' }
import { admin, insertMember, resetDb } from './helpers.ts'

beforeEach(resetDb)
afterAll(() => admin.end())

it.each(cases)('SQL нормализует «$raw» так же, как домен', async ({ raw, normalized }) => {
  const [row] = await admin<{ value: string }[]>`select app.normalize_email(${raw}) as value`
  expect(row!.value).toBe(normalized)
})

it('RLS включена на всех таблицах схемы app', async () => {
  const tables = await admin<{ name: string; rls: boolean }[]>`
    select c.relname as name, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'app' and c.relkind = 'r' order by 1`
  expect([...tables]).toEqual(
    ['audit_log', 'day_entries', 'imports', 'members', 'products', 'stock_counts', 'work_days'].map((name) => ({ name, rls: true })),
  )
})

it('один и тот же нормализованный email нельзя добавить дважды', async () => {
  await insertMember({ email: 'budi@example.com' })
  await expect(insertMember({ email: 'BUDI@example.com' })).rejects.toMatchObject({ code: '23505' })
})

it.each([{ role: 'owner' }, { status: 'deleted' }])('база не принимает неизвестные значения %o', async (bad) => {
  await expect(insertMember({ email: 'x@example.com', ...(bad as object) })).rejects.toMatchObject({ code: '23514' })
})

it.each([
  ['member', null],
  ['system', '00000000-0000-4000-8000-000000000001'],
])('журнал не принимает автора %s с id %s', async (kind, id) => {
  await expect(
    admin`insert into app.audit_log (actor_kind, actor_id, action, entity, entity_id, after)
          values (${kind}, ${id}, 'member.added', 'member', gen_random_uuid(), '{}')`,
  ).rejects.toMatchObject({ code: '23514' })
})
