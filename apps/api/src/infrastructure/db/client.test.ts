import { expect, it, vi } from 'vitest'
import { createDb, createPing } from './client.ts'

const ssl = (url: string) => createDb(url).$client.options.ssl
const remote = 'postgresql://plastic_api.ref:x@aws-0.pooler.example.com:6543/postgres'

it('соединение с удалённой базой шифруется, даже если в строке этого нет', () => {
  expect(ssl(remote)).toBe('require')
  expect(ssl(`${remote}?sslmode=disable`)).toBe('require')
})

it('более строгий режим из строки не ослабляется', () => {
  expect(ssl(`${remote}?sslmode=verify-full`)).toBe('verify-full')
})

it('локальная база работает без шифрования', () => {
  expect(ssl('postgresql://plastic_api:x@127.0.0.1:54322/postgres')).toBe(false)
  expect(ssl('postgresql://plastic_api:x@localhost:54322/postgres')).toBe(false)
})

it('проверка базы: удачный ответ помнится 30 секунд, неудачный — нет', async () => {
  let time = 0
  const execute = vi.fn().mockRejectedValueOnce(new Error('нет связи')).mockResolvedValue([])
  const ping = createPing({ execute } as never, () => time)
  await expect(ping()).rejects.toThrow('нет связи')
  await ping()
  time = 29_999
  await ping()
  expect(execute).toHaveBeenCalledTimes(2)
  time = 30_000
  await ping()
  expect(execute).toHaveBeenCalledTimes(3)
})
