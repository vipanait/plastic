import { execFile } from 'node:child_process'
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, beforeAll, expect, it } from 'vitest'

const run = promisify(execFile)
const api = resolve(import.meta.dirname, '..')
const output = join(api, '.vercel/output')
let isolated: string

// Копия вне репозитория: внутри него Node нашёл бы исходники и скрыл бы ошибку сборки.
beforeAll(async () => {
  await run(process.execPath, ['scripts/build.ts'], { cwd: api })
  isolated = await mkdtemp(join(tmpdir(), 'api-function-'))
  await cp(join(output, 'functions/index.func'), isolated, { recursive: true })
}, 30_000)
afterAll(() => rm(isolated, { recursive: true, force: true }))

it('собранная функция отвечает без репозитория и node_modules', async () => {
  const { handler } = JSON.parse(await readFile(join(isolated, '.vc-config.json'), 'utf8'))
  const script = `
    const { default: app } = await import(${JSON.stringify(join(isolated, handler))})
    const statuses = []
    for (const path of ['/v1/health', '/v1/me']) statuses.push((await app.fetch(new Request('http://api' + path))).status)
    console.log(JSON.stringify(statuses))
    process.exit(0)`
  const { stdout } = await run(process.execPath, ['--input-type=module', '-e', script], {
    cwd: isolated,
    env: {
      DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/postgres',
      SUPABASE_URL: 'https://project-ref.supabase.co',
      SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x',
    },
  })
  expect(JSON.parse(stdout)).toEqual([200, 401])
})

it('функция работает в Сингапуре на Node 24, все адреса ведут в неё', async () => {
  expect(JSON.parse(await readFile(join(isolated, '.vc-config.json'), 'utf8'))).toMatchObject({
    runtime: 'nodejs24.x', regions: ['sin1'], launcherType: 'Nodejs',
  })
  expect(JSON.parse(await readFile(join(output, 'config.json'), 'utf8'))).toEqual({
    version: 3, routes: [{ src: '/(.*)', dest: '/' }],
  })
})
