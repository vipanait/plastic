import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { parse } from 'yaml'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const site = JSON.parse(read('apps/web/vercel.json'))
const ciText = read('.github/workflows/ci.yml')
const ci = parse(ciText)

const headers = (source: string) =>
  Object.fromEntries(site.headers.find((rule: { source: string }) => rule.source === source).headers.map((h: { key: string; value: string }) => [h.key, h.value]))
const csp = Object.fromEntries(
  headers('/(.*)')['Content-Security-Policy'].split('; ').map((rule: string) => [rule.split(' ')[0], rule.split(' ').slice(1)]),
)

it('запросы к API перенаправляются раньше страниц сайта', () => {
  const [api, pages] = site.rewrites
  expect(site.rewrites).toHaveLength(2)
  expect(api.source).toBe('/api/:path*')
  expect(api.destination).toMatch(/^https:\/\/[a-z0-9.-]+\/:path\*$/)
  expect(pages.destination).toBe('/index.html')
})

it('пропавший файл сборки отвечает 404, а не страницей сайта', () => {
  const pages = new RegExp(`^${site.rewrites[1].source}$`)
  expect('/users').toMatch(pages)
  expect('/auth/callback').toMatch(pages)
  expect('/assets/index-old.js').not.toMatch(pages)
})

it('CSP: скрипты только свои, соединения только со своим доменом и одним проектом Supabase', () => {
  expect(csp['default-src']).toEqual(["'self'"])
  expect(csp['script-src']).toEqual(["'self'"])
  expect(csp['frame-ancestors']).toEqual(["'none'"])
  expect(csp['object-src']).toEqual(["'none'"])
  expect(csp['base-uri']).toEqual(["'self'"])
  expect(csp['connect-src']).toEqual(["'self'", expect.stringMatching(/^https:\/\/[a-z0-9-]+\.supabase\.co$/)])
  expect(headers('/(.*)')['X-Content-Type-Options']).toBe('nosniff')
})

it('Vercel не публикует сам: выпуск идёт только через GitHub Actions', () => {
  expect(site.git.deploymentEnabled).toBe(false)
  expect(JSON.parse(read('apps/api/vercel.json')).git.deploymentEnabled).toBe(false)
})

it('чужой pull request не получает секретов', () => {
  expect(ciText).not.toContain('pull_request_target')
  expect(ci.permissions).toEqual({ contents: 'read' })
  expect(ci.env).toBeUndefined()
  const withSecrets = Object.entries<Record<string, unknown>>(ci.jobs).filter(([, job]) => JSON.stringify(job).includes('secrets.'))
  expect(withSecrets.map(([name]) => name).sort()).toEqual(['deploy-api', 'deploy-web', 'migrate'])
  for (const [name, job] of withSecrets) {
    expect(job.environment, name).toBe('production')
    expect(job.if, name).toBe("github.ref == 'refs/heads/main'")
  }
})

it('порядок выпуска: проверки, база, API, сайт', () => {
  expect(ci.jobs.migrate.needs).toEqual(['unit', 'db'])
  expect(ci.jobs['deploy-api'].needs).toBe('migrate')
  expect(ci.jobs['deploy-web'].needs).toBe('deploy-api')
})

it('чужие действия закреплены по хешу коммита', () => {
  const uses = Object.values<{ steps: { uses?: string }[] }>(ci.jobs).flatMap((job) => job.steps.flatMap((step) => step.uses ?? []))
  expect(uses.length).toBeGreaterThan(0)
  for (const action of uses) expect(action).toMatch(/@[0-9a-f]{40}$/)
})

it('сайт публикуется, только если новый API отвечает', () => {
  const steps: { run?: string }[] = ci.jobs['deploy-api'].steps
  expect(steps.at(-2)?.run).toContain('deploy --prebuilt --prod')
  expect(steps.at(-1)?.run).toMatch(/curl .*--fail/)
  expect(steps.at(-1)?.run).toContain('v1/health')
  // Страница входа Vercel отвечает 302, поэтому смотрим и на содержимое ответа.
  expect(steps.at(-1)?.run).toContain(`jq -e '.status == "ok"'`)
})

it.each(['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'])('без %s сайт не собирается', async (missing) => {
  const { default: config } = await import('../apps/web/vite.config.ts')
  const env = { VITE_SUPABASE_URL: 'https://project-ref.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'x' }
  for (const [name, value] of Object.entries(env)) vi.stubEnv(name, name === missing ? '' : value)
  const run = async () => (config as (env: object) => unknown)({ command: 'build', mode: 'production' })
  await expect(run()).rejects.toThrowError(missing)
  vi.stubEnv(missing, env[missing as keyof typeof env])
  await expect(run()).resolves.toBeDefined()
  vi.unstubAllEnvs()
})
