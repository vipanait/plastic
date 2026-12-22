import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { parseArgs } from 'node:util'
import { addMember } from '../src/application/access/add-member.ts'
import { createDb } from '../src/infrastructure/db/client.ts'
import { createUnitOfWork } from '../src/infrastructure/db/unit-of-work.ts'

// Первый администратор и аварийное восстановление доступа: спецификация, FND-6 и FND-7.
const usage = 'Запуск: pnpm --filter @plastic/api add-first-admin --email <адрес> --name <имя>'
const messages: Record<string, string> = {
  EMAIL_ALREADY_EXISTS: 'Этот email уже есть в списке. Ничего не изменено.',
  INVALID_EMAIL: 'Некорректный email.',
  INVALID_NAME: 'Некорректное имя.',
}

process.exitCode = await main()

async function main(): Promise<number> {
  const input = readArgs()
  if (!input) {
    console.error(usage)
    return 1
  }
  const url = process.env.DATABASE_URL ?? (await askHidden('Строка подключения роли plastic_api (ввод не виден): '))
  let db: ReturnType<typeof createDb> | undefined
  try {
    db = createDb(url.trim())
    await addMember(createUnitOfWork(db))({ kind: 'system' }, { email: input.email, fullName: input.name, role: 'admin' })
    console.log('Администратор добавлен. Теперь можно войти на сайт через Google.')
    return 0
  } catch (error) {
    // Текст ошибки базы не выводим: в нём может быть строка подключения.
    const { code, cause } = error as { code?: string; cause?: { code?: string } }
    console.error(messages[code ?? ''] ?? `Не удалось выполнить команду. Код ошибки: ${cause?.code ?? code ?? 'неизвестен'}`)
    return 1
  } finally {
    await db?.$client.end({ timeout: 5 })
  }
}

function readArgs(): { email: string; name: string } | null {
  try {
    const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' } } })
    return values.email !== undefined && values.name !== undefined ? { email: values.email, name: values.name } : null
  } catch {
    return null
  }
}

function askHidden(question: string): Promise<string> {
  process.stdout.write(question)
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
  const prompt = createInterface({ input: process.stdin, output: silent, terminal: true })
  return new Promise((resolve) => {
    prompt.question('', (answer) => {
      prompt.close()
      process.stdout.write('\n')
      resolve(answer)
    })
  })
}
