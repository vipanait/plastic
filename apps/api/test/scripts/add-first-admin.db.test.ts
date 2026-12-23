import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { afterAll, beforeEach, expect, it } from 'vitest'
import { admin, apiUrl, insertMember, resetDb } from '../db/helpers.ts'

beforeEach(resetDb)
afterAll(() => admin.end())

function run(args: string[], databaseUrl: string | null = apiUrl): Promise<{ code: number | null; output: string }> {
  const { DATABASE_URL: _, ...env } = process.env
  return new Promise((done) => {
    const child = spawn(process.execPath, ['scripts/add-first-admin.ts', ...args], {
      cwd: resolve(import.meta.dirname, '../..'),
      env: { ...env, ...(databaseUrl === null ? {} : { DATABASE_URL: databaseUrl }) },
    })
    child.stdin.end()
    let output = ''
    child.stdout.on('data', (chunk) => { output += chunk })
    child.stderr.on('data', (chunk) => { output += chunk })
    child.on('close', (code) => done({ code, output }))
  })
}
const args = ['--email', 'Boss@example.com', '--name', 'Boss']

it('создаёт активного администратора от имени системы', async () => {
  expect(await run(args)).toEqual({ code: 0, output: expect.stringContaining('Администратор добавлен') })
  expect([...(await admin`select email, full_name, role, status, created_by from app.members`)]).toEqual([
    { email: 'Boss@example.com', full_name: 'Boss', role: 'admin', status: 'active', created_by: null },
  ])
  expect([...(await admin`select actor_kind, actor_id, action from app.audit_log`)]).toEqual([
    { actor_kind: 'system', actor_id: null, action: 'member.added' },
  ])
})

it('работает, когда другой администратор уже есть', async () => {
  await insertMember({ email: 'lost@example.com', role: 'admin' })
  expect((await run(args)).code).toBe(0)
})

it('повтор с тем же email ничего не меняет', async () => {
  await insertMember({ email: 'boss@example.com', role: 'worker' })
  expect(await run(args)).toEqual({ code: 1, output: expect.stringContaining('Этот email уже есть в списке') })
  expect([...(await admin`select role from app.members`)]).toEqual([{ role: 'worker' }])
})

it.each([
  [['--email', 'boss', '--name', 'Boss'], 'Некорректный email'],
  [['--email', 'boss@example.com', '--name', ' '], 'Некорректное имя'],
  [['--email', 'boss@example.com'], '--name'],
  [['--mail', 'boss@example.com'], '--email'],
])('%o: понятная ошибка', async (bad, text) => {
  expect(await run(bad)).toEqual({ code: 1, output: expect.stringContaining(text) })
})

it.each(['postgresql://plastic_api:very-secret@127.0.0.1:1/postgres', 'plastic_api:very-secret@host', apiUrl.replace('local-only', 'very-secret')])(
  'при ошибке подключения пароль не выводится',
  async (url) => {
    const { code, output } = await run(args, url)
    expect(code).toBe(1)
    expect(output).toContain('Не удалось')
    expect(output).not.toContain('very-secret')
  },
)

it('строку подключения не ввели', async () => {
  const { code, output } = await run(args, null)
  expect(output).toContain('Строка подключения не введена')
  expect(code).toBe(1)
})
