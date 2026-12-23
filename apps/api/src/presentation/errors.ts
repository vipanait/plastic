import type { ApiErrorBody, ErrorCode } from '@plastic/contracts'
import type { Context } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { AccessError, ApplicationError } from '../application/access/errors.ts'
import { DayRejected } from '../application/production/day-rejected.ts'
import { ProductionError } from '../application/production/errors.ts'

export class Unauthenticated extends Error {}

export type Log = (entry: Record<string, unknown>) => void

const statuses = {
  INVALID_EMAIL: 400,
  INVALID_NAME: 400,
  ACCESS_NOT_ALLOWED: 403,
  FORBIDDEN: 403,
  // До ответа не доходит: LinkAccount превращает её в ACCESS_NOT_ALLOWED.
  ALREADY_LINKED: 403,
  MEMBER_NOT_FOUND: 404,
  EMAIL_ALREADY_EXISTS: 409,
  VERSION_CONFLICT: 409,
  LAST_ADMIN: 409,
  CANNOT_CHANGE_SELF: 409,
  INVALID_QUANTITY: 400,
  INVALID_SIZE: 400,
  INVALID_PRODUCT_NAME: 400,
  INVALID_PRODUCT: 400,
  PRODUCT_NOT_FOUND: 404,
  PRODUCT_ALREADY_EXISTS: 409,
  PRODUCT_HAS_ENTRIES: 409,
  PRODUCT_HAS_BALANCE: 409,
  PP_PACK_REQUIRED: 409,
  PRODUCT_HIDDEN: 409,
  COUNT_NOT_FOUND: 404,
  INVALID_PARTS: 400,
  DATE_IN_FUTURE: 400,
  DAY_CLOSED: 403,
  NOT_ENOUGH_STOCK: 409,
  CONFIRMATION_REQUIRED: 409,
} as const satisfies Record<AccessError['code'] | ApplicationError['code'] | ProductionError['code'] | DayRejected['code'], ContentfulStatusCode>

const fieldsOf: Partial<Record<ErrorCode, string[]>> = {
  INVALID_EMAIL: ['email'],
  EMAIL_ALREADY_EXISTS: ['email'],
  INVALID_NAME: ['full_name'],
  PRODUCT_ALREADY_EXISTS: ['name'],
}

export function failure(c: Context, status: ContentfulStatusCode, code: ErrorCode, fields = fieldsOf[code]) {
  const body: ApiErrorBody = { error: { code, ...(fields?.length ? { fields } : {}) } }
  return c.json(body, status)
}

export const handleError =
  (log: Log) =>
  (error: Error, c: Context): Response => {
    if (error instanceof Unauthenticated) return failure(c, 401, 'UNAUTHENTICATED')
    if (error instanceof ApplicationError || error instanceof AccessError) {
      const code = error.code === 'ALREADY_LINKED' ? 'ACCESS_NOT_ALLOWED' : error.code
      return failure(c, statuses[error.code], code)
    }
    if (error instanceof ProductionError) return failure(c, statuses[error.code], error.code, error.field ? [error.field] : [])
    if (error instanceof DayRejected) {
      const items = error.items.map(({ productId, ...issue }) => ({ product_id: productId, ...issue }))
      return c.json({ error: { code: error.code, items } } satisfies ApiErrorBody, statuses[error.code])
    }
    // Библиотека так сообщает о битом JSON (400) и о теле не в JSON (415).
    if (error instanceof HTTPException && error.status < 500) return failure(c, 400, 'VALIDATION_FAILED')
    // Тексты ошибок базы содержат значения запроса, в том числе email, поэтому в лог идут только тип, код и место.
    log({
      event: 'unhandled_error',
      method: c.req.method,
      path: c.req.path,
      error: error.name,
      // Ошибка запроса лежит в cause, ошибка подключения приходит сама.
      code: (error as { code?: unknown }).code ?? (error.cause as { code?: unknown } | undefined)?.code,
      stack: error.stack?.split('\n').filter((line) => line.startsWith('    at ')).slice(0, 8),
    })
    return failure(c, 500, 'INTERNAL_ERROR')
  }
