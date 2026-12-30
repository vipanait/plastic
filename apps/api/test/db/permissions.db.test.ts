import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import postgres from 'postgres'
import { admin, apiUrl, asRole, insertMember, resetDb } from './helpers.ts'

const denied = { code: '42501' }

beforeAll(async () => {
  await resetDb()
  await insertMember({ email: 'budi@example.com' })
})
afterAll(() => admin.end())

const attempt = (role: string, query: string) => asRole(role, (sql) => sql.unsafe(query))

describe('plastic_api', () => {
  it('зависший запрос прерывается сам', async () => {
    const api = postgres(apiUrl, { max: 1 })
    try {
      const [limits] = await api`select current_setting('statement_timeout') as query, current_setting('lock_timeout') as lock,
        current_setting('idle_in_transaction_session_timeout') as idle`
      expect(limits).toEqual({ query: '15s', lock: '5s', idle: '15s' })
    } finally {
      await api.end()
    }
  })

  it.each([
    "update app.audit_log set action = 'x'",
    'delete from app.audit_log',
    'truncate app.audit_log',
    'delete from app.members',
    'delete from app.products',
    'delete from app.work_days',
    'delete from app.day_entries',
    'delete from app.day_stages',
    'delete from app.stock_counts',
    'delete from app.imports',
    'truncate app.day_entries',
    "insert into app.imports (id, last_date, checksums, entry_count) values (gen_random_uuid(), '2026-01-01', '[]', 0)",
    'create table app.hack (id int)',
    'select app.before_user_created(\'{}\')',
  ])('не может: %s', async (query) => {
    await expect(attempt('plastic_api', query)).rejects.toMatchObject(denied)
  })

  it('видит и меняет людей', async () => {
    expect(await attempt('plastic_api', "update app.members set full_name = 'Budi S' returning full_name")).toHaveLength(1)
  })

  it('добавляет и читает журнал', async () => {
    const rows = await asRole('plastic_api', async (sql) => {
      await sql`insert into app.audit_log (actor_kind, action, entity, entity_id, after)
                values ('system', 'member.added', 'member', gen_random_uuid(), '{}')`
      return sql`select action from app.audit_log`
    })
    expect([...rows]).toEqual([{ action: 'member.added' }])
  })
})

describe.each(['anon', 'authenticated'])('%s', (role) => {
  it.each([
    ...['members', 'audit_log', 'products', 'work_days', 'day_entries', 'day_stages', 'stock_counts', 'imports'].map((table) => `select * from app.${table}`),
    "select app.normalize_email('a')", "select app.before_user_created('{}')",
  ])(
    'не может: %s',
    async (query) => {
      await expect(attempt(role, query)).rejects.toMatchObject(denied)
    },
  )
})

describe('supabase_auth_admin', () => {
  it.each(["update app.members set role = 'admin'", "insert into app.members (id) values (gen_random_uuid())", 'select * from app.audit_log'])(
    'не может: %s',
    async (query) => {
      await expect(attempt('supabase_auth_admin', query)).rejects.toMatchObject(denied)
    },
  )
})
