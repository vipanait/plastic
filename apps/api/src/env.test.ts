import { expect, it } from 'vitest'
import { readEnv } from './env.ts'

const valid = { DATABASE_URL: 'postgresql://u:secret@h:6543/postgres', SUPABASE_URL: 'https://project-ref.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'k' }

it('убирает косую черту в конце адреса', () => {
  expect(readEnv(valid).SUPABASE_URL).toBe('https://project-ref.supabase.co')
})

it('называет неверные переменные, но не показывает значения', () => {
  const run = () => readEnv({ ...valid, DATABASE_URL: 'mysql://u:secret@h', SUPABASE_PUBLISHABLE_KEY: undefined })
  expect(run).toThrowError('DATABASE_URL, SUPABASE_PUBLISHABLE_KEY')
  expect(run).not.toThrowError(/secret/)
})
