import en from '../locales/en.json'
import { ApiError } from './api-client.ts'

/** Ключ перевода для любой ошибки. Незнакомая показывается как ошибка сервера. */
export function errorKey(error: unknown): string {
  const code = error instanceof ApiError ? error.code : 'INTERNAL_ERROR'
  return `error.${code in en.error ? code : 'INTERNAL_ERROR'}`
}
