import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

/** Пулер Supabase в режиме транзакций не поддерживает подготовленные запросы (FND-4). */
export const createDb = (url: string) =>
  drizzle(postgres(url, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10, ssl: sslMode(new URL(url)) }))

/** Сама библиотека по умолчанию не шифрует соединение. */
function sslMode({ hostname, searchParams }: URL): false | 'require' | 'verify-full' {
  if (hostname === 'localhost' || hostname === '127.0.0.1') return false
  return searchParams.get('sslmode') === 'verify-full' ? 'verify-full' : 'require'
}

export type Db = ReturnType<typeof createDb>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Отвечает ли база. Проверку вызывают без входа, поэтому удачный ответ помним 30 секунд. */
export function createPing(db: Db, now = Date.now): () => Promise<void> {
  let checked = -Infinity
  return async () => {
    if (now() - checked < 30_000) return
    await db.execute(sql`select 1`)
    checked = now()
  }
}
