import { createRoute, type OpenAPIHono, type RouteConfig, type RouteHandler } from '@hono/zod-openapi'
import type { Role } from '@plastic/contracts'
import type { MiddlewareHandler } from 'hono'
import { ApplicationError } from '../application/access/errors.ts'
import type { MemberDto } from '../application/access/member-dto.ts'
import type { TokenVerifier } from '../application/access/ports.ts'
import { Unauthenticated } from './errors.ts'

export type AppEnv = { Variables: { member: MemberDto } }
export type App = OpenAPIHono<AppEnv>
export type Access = 'public' | readonly [Role, ...Role[]]

export interface GuardDeps {
  tokens: TokenVerifier
  getCurrentMember(signedIn: { authUserId: string; accessToken: string }): Promise<MemberDto>
}

const declared = new WeakMap<object, Map<string, Access>>()

/** Объявленные маршруты и их роли, например «GET /v1/me». */
export const declaredRoutes = (app: App): ReadonlyMap<string, Access> => declared.get(app) ?? new Map()

/** Единственный способ добавить маршрут: без ролей он не создаётся. */
export function createRouter(app: App, deps: GuardDeps) {
  const routes = new Map<string, Access>()
  declared.set(app, routes)

  return function route<const C extends RouteConfig>(access: Access, config: C, handler: RouteHandler<C, AppEnv>): void {
    const definition = createRoute({
      ...config,
      ...(access === 'public' ? {} : { security: [{ bearer: [] }], middleware: guard(access, deps) }),
    })
    routes.set(`${config.method.toUpperCase()} ${definition.getRoutingPath()}`, access)
    app.openapi(definition as never, handler as never)
  }
}

/** Падает, если маршрут добавлен в обход route(). «ALL /*» — общий обработчик app.use(), а не маршрут. */
export function assertAllDeclared(app: App): void {
  const known = declaredRoutes(app)
  for (const { method, path } of app.routes) {
    const name = `${method} ${path}`
    if (name !== 'ALL /*' && !known.has(name)) throw new Error(`У маршрута ${name} не указаны роли`)
  }
}

const guard =
  (allowed: readonly Role[], deps: GuardDeps): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const accessToken = /^Bearer (\S+)$/.exec(c.req.header('authorization') ?? '')?.[1]
    const authUserId = accessToken ? await deps.tokens.verify(accessToken) : null
    if (!accessToken || !authUserId) throw new Unauthenticated()
    const member = await deps.getCurrentMember({ authUserId, accessToken })
    if (!allowed.includes(member.role)) throw new ApplicationError('FORBIDDEN')
    c.set('member', member)
    await next()
  }
