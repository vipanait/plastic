import postgres from 'postgres'

/** Адреса только локальной базы из supabase/config.jsonc. Пароли стандартные, к рабочей базе не подходят. */
const host = '127.0.0.1:54322/postgres'
export const adminUrl = `postgresql://supabase_admin:postgres@${host}`
/** Роль, от имени которой на рабочей базе идут миграции и перенос из Excel. */
export const migrationsUrl = `postgresql://postgres:postgres@${host}`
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
  await admin`truncate app.audit_log, app.imports, app.stock_counts, app.day_entries, app.day_stages, app.work_days, app.products, app.members
              restart identity cascade`
}

export async function insertMember(member: {
  email: string
  normalized?: string
  fullName?: string
  role?: 'worker' | 'admin'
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

const insertRow = async (table: string, row: Record<string, unknown>) => {
  const [saved] = await admin<Record<string, unknown>[]>`insert into ${admin(`app.${table}`)} ${admin(row)} returning *`
  return saved!
}

/** По умолчанию сырьё в килограммах. */
export async function insertProduct(values: Record<string, unknown> = {}): Promise<string> {
  const name = (values.name as string | undefined) ?? 'BIJI PPY'
  const row = await insertRow('products', { id: crypto.randomUUID(), kind: 'raw', name, name_normalized: name.toUpperCase(), unit: 'kg', ...values })
  return row.id as string
}
export const insertSize = (name: string, values: Record<string, unknown> = {}) =>
  insertProduct({ kind: 'lem', name, size_width: name.split('X')[0], size_mark: name.split(' ')[1] ?? null, ...values })

export const insertRoll = (name: string, values: Record<string, unknown> = {}) =>
  insertProduct({ kind: 'roll', name, size_width: name.split('X')[0], size_thickness: name.split('X')[1], ...values })

export async function insertEntry(values: { product_id: string; work_date: string } & Record<string, unknown>): Promise<void> {
  await admin`insert into app.work_days (work_date) values (${values.work_date}) on conflict do nothing`
  await insertRow('day_entries', values)
}
export async function insertCount(values: { product_id: string; count_date: string; qty: number | string } & Record<string, unknown>): Promise<string> {
  return (await insertRow('stock_counts', { id: crypto.randomUUID(), source: 'person', ...values })).id as string
}
