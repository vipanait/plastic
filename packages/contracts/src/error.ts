import { z } from 'zod'

/** Все коды ошибок API. Тексты на языке человека подставляет сайт. */
export const errorCodes = [
  'VALIDATION_FAILED',
  'INVALID_EMAIL',
  'INVALID_NAME',
  'UNAUTHENTICATED',
  'ACCESS_NOT_ALLOWED',
  'FORBIDDEN',
  'NOT_FOUND',
  'MEMBER_NOT_FOUND',
  'EMAIL_ALREADY_EXISTS',
  'VERSION_CONFLICT',
  'LAST_ADMIN',
  'CANNOT_CHANGE_SELF',
  'INVALID_QUANTITY',
  'INVALID_SIZE',
  'INVALID_PRODUCT_NAME',
  'INVALID_PRODUCT',
  'PRODUCT_NOT_FOUND',
  'PRODUCT_ALREADY_EXISTS',
  'PRODUCT_HAS_ENTRIES',
  'PRODUCT_HAS_BALANCE',
  'PP_PACK_REQUIRED',
  'INVALID_PARTS',
  'DATE_IN_FUTURE',
  'DAY_CLOSED',
  'INTERNAL_ERROR',
] as const
export type ErrorCode = (typeof errorCodes)[number]

export const errorSchema = z.object({
  error: z.object({ code: z.enum(errorCodes), fields: z.array(z.string()).optional() }),
})
export type ApiErrorBody = z.infer<typeof errorSchema>
