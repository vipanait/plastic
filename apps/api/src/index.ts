// Импорт нужен Vercel: по нему сборка находит файл входа.
import type { Hono } from 'hono'
import { composeFromEnv } from './composition.ts'
import { readEnv } from './env.ts'
import type { AppEnv } from './presentation/route.ts'

const app: Hono<AppEnv> = composeFromEnv(readEnv(process.env))

export default app
