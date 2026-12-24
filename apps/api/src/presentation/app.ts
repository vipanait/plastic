import { OpenAPIHono, z } from '@hono/zod-openapi'
import { type AccessDeps, accessRoutes } from './access-routes.ts'
import { type CountDeps, countRoutes } from './count-routes.ts'
import { type DayDeps, dayRoutes } from './day-routes.ts'
import { failure, handleError, type Log } from './errors.ts'
import { type ProductDeps, productRoutes } from './product-routes.ts'
import { type ReportDeps, reportRoutes } from './report-routes.ts'
import { type App, type AppEnv, assertAllDeclared, createRouter, type GuardDeps } from './route.ts'

export interface AppDeps extends GuardDeps, AccessDeps, ProductDeps, DayDeps, CountDeps, ReportDeps {
  pingDb: () => Promise<void>
  log: Log
}

export function createApp(deps: AppDeps): App {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => (result.success ? undefined : failure(c, 400, 'VALIDATION_FAILED', fieldNames(result.error))),
  })
  app.use(async (c, next) => {
    await next()
    c.header('cache-control', 'no-store')
  })
  app.onError(handleError(deps.log))
  app.notFound((c) => failure(c, 404, 'NOT_FOUND'))
  app.openAPIRegistry.registerComponent('securitySchemes', 'bearer', { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' })

  const route = createRouter(app, deps)
  route(
    'public',
    {
      method: 'get', path: '/v1/health', summary: 'Проверка работоспособности',
      responses: { 200: { description: 'Работает', content: { 'application/json': { schema: z.object({ status: z.literal('ok') }) } } } },
    },
    (c) => c.json({ status: 'ok' as const }, 200),
  )
  route(
    'public',
    {
      method: 'get', path: '/v1/health/db', summary: 'Проверка вместе с базой',
      responses: { 200: { description: 'База отвечает', content: { 'application/json': { schema: z.object({ status: z.literal('ok') }) } } } },
    },
    async (c) => {
      await deps.pingDb()
      return c.json({ status: 'ok' as const }, 200)
    },
  )
  accessRoutes(route, deps)
  productRoutes(route, deps)
  dayRoutes(route, deps)
  countRoutes(route, deps)
  reportRoutes(route, deps)
  assertAllDeclared(app)
  return app
}

export const openApiDocument = (app: App) =>
  app.getOpenAPI31Document({ openapi: '3.1.0', info: { title: 'TSA: учёт работы фабрики', version: '1' } })

function fieldNames(error: { issues: readonly { code?: string; path: PropertyKey[]; keys?: string[] }[] }): string[] {
  const names = error.issues.flatMap((issue) => (issue.code === 'unrecognized_keys' ? (issue.keys ?? []) : [issue.path.join('.')]))
  return [...new Set(names.filter((name) => name !== ''))]
}
