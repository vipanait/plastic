import {
  dayStages, type Locale, locales, type MemberStatus, memberStatuses, outReasons, type ProductKind, productKinds, type ProductLine, productLines,
  type ProductStatus, productStatuses, type ProductUnit, productUnits, type Role, roles, type SizeMark, sizeMarks, stageMarks,
} from '@plastic/domain'
import { bigint, boolean, date, integer, jsonb, numeric, pgSchema, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core'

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
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const products = app.table('products', {
  id: uuid().primaryKey(),
  kind: text({ enum: productKinds }).$type<ProductKind>().notNull(),
  name: text().notNull(),
  nameNormalized: text('name_normalized').notNull(),
  line: text({ enum: productLines }).$type<ProductLine>(),
  unit: text({ enum: productUnits }).$type<ProductUnit>().notNull(),
  kgPerPack: numeric('kg_per_pack', { precision: 8, scale: 2 }),
  isPpPack: boolean('is_pp_pack').notNull().default(false),
  sizeWidth: numeric('size_width', { precision: 6, scale: 2 }),
  sizeThickness: numeric('size_thickness', { precision: 4, scale: 2 }),
  sizeMark: text('size_mark', { enum: sizeMarks }).$type<SizeMark>(),
  sortOrder: integer('sort_order').notNull().default(0),
  status: text({ enum: productStatuses }).$type<ProductStatus>().notNull(),
  version: integer().notNull().default(1),
  createdBy: uuid('created_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const dayStageMarks = app.table('day_stages', {
  workDate: date('work_date').notNull(),
  stage: text({ enum: dayStages }).notNull(),
  mark: text({ enum: stageMarks }),
  updatedBy: uuid('updated_by').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.workDate, table.stage] })])

const quantity = (name: string) => numeric(name, { precision: 12, scale: 2 }).notNull().default('0')

export const workDays = app.table('work_days', {
  id: uuid().primaryKey().defaultRandom(),
  workDate: date('work_date').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  inkKg: quantity('ink_kg'),
  thinnerL: quantity('thinner_l'),
})

export const dayEntries = app.table(
  'day_entries',
  {
    productId: uuid('product_id').notNull(),
    workDate: date('work_date').notNull(),
    qtyIn: quantity('qty_in'),
    qtyReturned: quantity('qty_returned'),
    qtyOut: quantity('qty_out'),
    qtyOutOther: quantity('qty_out_other'),
    outReason: text('out_reason', { enum: outReasons }),
    inIsAuto: boolean('in_is_auto').notNull().default(false),
    version: integer().notNull().default(1),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.productId, table.workDate] })],
)

export const stockCounts = app.table('stock_counts', {
  id: uuid().primaryKey(),
  productId: uuid('product_id').notNull(),
  countDate: date('count_date').notNull(),
  qty: numeric({ precision: 12, scale: 2 }).notNull(),
  note: text(),
  source: text({ enum: ['person', 'import'] }).notNull(),
  status: text({ enum: ['active', 'cancelled'] }).notNull().default('active'),
  version: integer().notNull().default(1),
  createdBy: uuid('created_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const imports = app.table('imports', {
  id: uuid().primaryKey(),
  lastDate: date('last_date').notNull(),
  checksums: jsonb().$type<string[]>().notNull(),
  entryCount: integer('entry_count').notNull(),
})
