import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, expect, it } from 'vitest'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '..')
const created: string[] = []

afterEach(async () => {
  await Promise.all(created.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

/** Кладёт файл с одним импортом в пустую копию структуры репозитория и возвращает нарушенные правила. */
async function violations(from: string, to: string): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'layers-'))
  created.push(dir)
  const write = async (file: string, text: string) => {
    await mkdir(dirname(join(dir, file)), { recursive: true })
    await writeFile(join(dir, file), text)
  }
  if (to.startsWith('.')) await write(join(dirname(from), to), 'export const x = 1\n')
  await write(from, `import { x } from '${to}'\nexport const y = x\n`)
  const { stdout } = await run(
    join(root, 'node_modules/.bin/depcruise'),
    [
      '--config', join(root, '.dependency-cruiser.cjs'),
      '--output-type', 'json',
      from,
    ],
    { cwd: dir },
  ).catch((error: { stdout?: string }) => {
    if (error.stdout) return { stdout: error.stdout }
    throw error
  })
  const report = JSON.parse(stdout) as { summary: { violations: { rule: { name: string } }[] } }
  return report.summary.violations.map((violation) => violation.rule.name)
}

it.each([
  ['packages/domain/src/a.ts', 'zod', 'domain-is-pure'],
  ['apps/api/src/application/a.ts', '../infrastructure/b.ts', 'application-only-domain'],
  ['apps/api/src/application/a.ts', 'drizzle-orm', 'application-only-domain'],
  ['apps/api/src/infrastructure/a.ts', '../presentation/b.ts', 'infrastructure-no-presentation'],
  ['apps/api/src/presentation/a.ts', '../infrastructure/b.ts', 'presentation-no-infrastructure'],
  ['apps/api/src/presentation/a.ts', '@plastic/domain', 'presentation-no-infrastructure'],
  ['packages/contracts/src/a.ts', '@plastic/domain', 'contracts-only-zod'],
  ['apps/web/src/a.ts', '@plastic/api', 'web-no-api'],
])('%s не может импортировать %s', async (from, to, rule) => {
  expect(await violations(from, to)).toContain(rule)
})

it.each([
  ['packages/domain/src/access/a.ts', './b.ts'],
  ['packages/contracts/src/a.ts', 'zod'],
  ['apps/api/src/application/a.ts', '@plastic/domain'],
  ['apps/api/src/infrastructure/a.ts', '../application/b.ts'],
  ['apps/api/src/presentation/a.ts', '../application/b.ts'],
  ['apps/api/src/presentation/a.ts', '@plastic/contracts'],
  ['apps/web/src/a.ts', '@plastic/domain'],
])('%s может импортировать %s', async (from, to) => {
  expect(await violations(from, to)).toEqual([])
})
