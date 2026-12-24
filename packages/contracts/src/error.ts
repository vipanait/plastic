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
  'PRODUCT_HIDDEN',
  'COUNT_NOT_FOUND',
  'INVALID_PARTS',
  'DATE_IN_FUTURE',
  'DAY_CLOSED',
  'NOT_ENOUGH_STOCK',
  'CONFIRMATION_REQUIRED',
  'INTERNAL_ERROR',
] as const
export type ErrorCode = (typeof errorCodes)[number]

export const dayIssueCodes = [
  'VERSION_CONFLICT', 'PRODUCT_NOT_FOUND', 'PRODUCT_HIDDEN', 'INVALID_QUANTITY', 'INVALID_PARTS', 'NOT_ENOUGH_STOCK', 'UNUSUALLY_LARGE', 'UNUSUAL_COLUMN',
] as const
export const dayWarningSchema = z.strictObject({ product_id: z.uuid(), code: z.enum(dayIssueCodes), column: z.enum(['in', 'out']).optional() })
/** Что не так с позицией при сохранении дня. date — первый день, где остаток станет меньше нуля. */
export const dayIssueSchema = dayWarningSchema.extend({ date: z.iso.date().optional() })

export const errorSchema = z.object({
  error: z.object({ code: z.enum(errorCodes), fields: z.array(z.string()).optional(), items: z.array(dayIssueSchema).optional() }),
})
export type DayIssueCode = (typeof dayIssueCodes)[number]
export type DayWarning = z.infer<typeof dayWarningSchema>
export type DayIssue = z.infer<typeof dayIssueSchema>
export type ApiErrorBody = z.infer<typeof errorSchema>
