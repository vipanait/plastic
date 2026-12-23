import { z } from 'zod'

function isTimeZone(name: string): boolean {
  try {
    return name.includes('/') && new Intl.DateTimeFormat('en', { timeZone: name }) !== null
  } catch {
    return false
  }
}

const schema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  SUPABASE_URL: z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, '')),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  /** По нему считается «сегодня» (PRD-8). */
  FACTORY_TIME_ZONE: z.string().refine(isTimeZone).default('Asia/Jakarta'),
})
export type Env = z.infer<typeof schema>

/** Называет переменные с ошибкой, но не их значения: в них есть пароль. */
export function readEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source)
  if (result.success) return result.data
  const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))]
  throw new Error(`Не заданы или неверны переменные окружения: ${names.join(', ')}`)
}
