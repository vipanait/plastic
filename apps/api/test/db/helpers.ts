import postgres from 'postgres'

/** Адреса только локальной базы из supabase/config.jsonc. Пароли стандартные, к рабочей базе не подходят. */
const host = '127.0.0.1:54322/postgres'
export const adminUrl = `postgresql://supabase_admin:postgres@${host}`
export const apiUrl = `postgresql://plastic_api:local-only@${host}`

export type Sql = postgres.Sql

export const admin: Sql = postgres(adminUrl, { max: 2, onnotice: () => {} })

/** Выполняет запросы от имени другой роли базы. Транзакция откатывается. */
export async function asRole<T>(role: string, run: (sql: postgres.TransactionSql) => Promise<T>): Promise<T> {
  let result: { value: T } | undefined
  const rollback = new Error('rollback')
  await admin
    .begin(async (sql) => {
      await sql`select set_config('role', ${role}, true)`
      result = { value: await run(sql) }
      throw rollback
    })
    .catch((error: unknown) => {
      if (error !== rollback) throw error
    })
  return result!.value
}

export async function resetDb(): Promise<void> {
  await admin`truncate app.audit_log, app.members restart identity cascade`
}

export async function insertMember(member: {
  email: string
  normalized?: string
  fullName?: string
  role?: 'worker' | 'manager' | 'admin'
  status?: 'active' | 'blocked'
  authUserId?: string | null
}): Promise<string> {
  const [row] = await admin<{ id: string }[]>`
    insert into app.members (id, email, email_normalized, full_name, role, status, auth_user_id)
    values (gen_random_uuid(), ${member.email}, ${member.normalized ?? member.email.toLowerCase()},
            ${member.fullName ?? 'Test Person'}, ${member.role ?? 'worker'}, ${member.status ?? 'active'},
            ${member.authUserId ?? null})
    returning id`
  return row!.id
}
