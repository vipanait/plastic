import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

/** Пулер Supabase в режиме транзакций не поддерживает подготовленные запросы (FND-4). */
export const createDb = (url: string) => drizzle(postgres(url, { prepare: false, max: 1, idle_timeout: 20, connect_timeout: 10 }))

export type Db = ReturnType<typeof createDb>
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
