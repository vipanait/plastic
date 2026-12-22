import { z } from '@hono/zod-openapi'
import {
  addMemberSchema,
  changeLocaleSchema,
  errorSchema,
  type Locale,
  type Me,
  type Member,
  meSchema,
  memberListSchema,
  memberSchema,
  updateMemberSchema,
} from '@plastic/contracts'
import type { MemberDto } from '../application/access/member-dto.ts'
import type { Actor } from '../application/access/ports.ts'
import type { UpdateMemberInput } from '../application/access/update-member.ts'
import type { createRouter } from './route.ts'

export interface AccessDeps {
  listMembers(): Promise<MemberDto[]>
  addMember(actor: Actor, input: { email: string; fullName: string; role: MemberDto['role'] }): Promise<MemberDto>
  updateMember(actorId: string, input: UpdateMemberInput): Promise<MemberDto>
  changeLocale(memberId: string, locale: Locale): Promise<MemberDto>
}

const everyone = ['worker', 'manager', 'admin'] as const

const json = <T extends z.ZodType>(schema: T, description: string) => ({ description, content: { 'application/json': { schema } } })
const body = <T extends z.ZodType>(schema: T) => ({ required: true, content: { 'application/json': { schema } } })
const failed = { default: json(errorSchema, 'Ошибка') }

const toMember = (m: MemberDto): Member => ({
  id: m.id, email: m.email, full_name: m.fullName, role: m.role, status: m.status, has_signed_in: m.hasSignedIn, version: m.version,
})
const toMe = (m: MemberDto): Me => ({ id: m.id, email: m.email, full_name: m.fullName, role: m.role, locale: m.locale })

export function accessRoutes(route: ReturnType<typeof createRouter>, deps: AccessDeps): void {
  route(everyone, { method: 'get', path: '/v1/me', summary: 'Кто вошёл', responses: { 200: json(meSchema, 'Человек'), ...failed } }, (c) =>
    c.json(toMe(c.get('member')), 200),
  )

  route(
    everyone,
    {
      method: 'patch', path: '/v1/me', summary: 'Сменить свой язык',
      request: { body: body(changeLocaleSchema) },
      responses: { 200: json(meSchema, 'Человек'), ...failed },
    },
    async (c) => c.json(toMe(await deps.changeLocale(c.get('member').id, c.req.valid('json').locale)), 200),
  )

  route(
    ['admin'],
    { method: 'get', path: '/v1/members', summary: 'Список людей', responses: { 200: json(memberListSchema, 'Список'), ...failed } },
    async (c) => c.json({ members: (await deps.listMembers()).map(toMember) }, 200),
  )

  route(
    ['admin'],
    {
      method: 'post', path: '/v1/members', summary: 'Добавить человека',
      request: { body: body(addMemberSchema) },
      responses: { 201: json(memberSchema, 'Добавлен'), ...failed },
    },
    async (c) => {
      const { email, full_name, role } = c.req.valid('json')
      return c.json(toMember(await deps.addMember({ kind: 'member', id: c.get('member').id }, { email, fullName: full_name, role })), 201)
    },
  )

  route(
    ['admin'],
    {
      method: 'patch', path: '/v1/members/{id}', summary: 'Изменить имя, роль или статус',
      request: { params: z.object({ id: z.uuid() }), body: body(updateMemberSchema) },
      responses: { 200: json(memberSchema, 'Изменён'), ...failed },
    },
    async (c) => {
      const { version, role, status, full_name } = c.req.valid('json')
      const input = { id: c.req.valid('param').id, version, role, status, fullName: full_name }
      return c.json(toMember(await deps.updateMember(c.get('member').id, input)), 200)
    },
  )
}
