import { type Locale, locales, type MemberStatus, memberStatuses, type Role, roles } from '@plastic/domain'
import { bigint, integer, jsonb, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'

// Описание для запросов. Источник истины для таблиц и прав: supabase/migrations.
const app = pgSchema('app')

export const members = app.table('members', {
  id: uuid().primaryKey(),
  email: text().notNull(),
  emailNormalized: text('email_normalized').notNull(),
  fullName: text('full_name').notNull(),
  role: text({ enum: roles }).$type<Role>().notNull(),
  status: text({ enum: memberStatuses }).$type<MemberStatus>().notNull(),
  authUserId: uuid('auth_user_id'),
  locale: text({ enum: locales }).$type<Locale>(),
  version: integer().notNull(),
  createdBy: uuid('created_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const auditLog = app.table('audit_log', {
  id: bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  actorKind: text('actor_kind', { enum: ['member', 'system'] }).notNull(),
  actorId: uuid('actor_id'),
  action: text().notNull(),
  entity: text().notNull(),
  entityId: uuid('entity_id').notNull(),
  before: jsonb(),
  after: jsonb().notNull(),
})
