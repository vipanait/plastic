import { expect, it } from 'vitest'
import { readEnv } from './env.ts'

const valid = { DATABASE_URL: 'postgresql://u:secret@h:6543/postgres', SUPABASE_URL: 'https://project-ref.supabase.co/', SUPABASE_PUBLISHABLE_KEY: 'k' }

it('убирает косую черту в конце адреса', () => {
  expect(readEnv(valid).SUPABASE_URL).toBe('https://project-ref.supabase.co')
})

it('часовой пояс фабрики: по умолчанию Джакарта, неизвестный не принимается', () => {
  expect(readEnv(valid).FACTORY_TIME_ZONE).toBe('Asia/Jakarta')
  expect(readEnv({ ...valid, FACTORY_TIME_ZONE: 'Asia/Makassar' }).FACTORY_TIME_ZONE).toBe('Asia/Makassar')
  expect(() => readEnv({ ...valid, FACTORY_TIME_ZONE: 'Jakarta' })).toThrowError('FACTORY_TIME_ZONE')
})

it('называет неверные переменные, но не показывает значения', () => {
  const run = () => readEnv({ ...valid, DATABASE_URL: 'mysql://u:secret@h', SUPABASE_PUBLISHABLE_KEY: undefined })
  expect(run).toThrowError('DATABASE_URL, SUPABASE_PUBLISHABLE_KEY')
  expect(run).not.toThrowError(/secret/)
})
