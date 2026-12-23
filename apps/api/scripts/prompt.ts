import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

/** Спрашивает секрет: ввод на экране не виден. */
export function askHidden(question: string): Promise<string> {
  process.stdout.write(question)
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
  return read(createInterface({ input: process.stdin, output: silent, terminal: true })).finally(() => process.stdout.write('\n'))
}

export function ask(question: string): Promise<string> {
  process.stdout.write(question)
  return read(createInterface({ input: process.stdin }))
}

/** Закрытый ввод — пустой ответ, иначе команда ждала бы вечно. */
const read = (prompt: ReturnType<typeof createInterface>): Promise<string> =>
  new Promise((resolve) => {
    prompt.once('line', (answer) => {
      resolve(answer)
      prompt.close()
    })
    prompt.once('close', () => resolve(''))
  })
