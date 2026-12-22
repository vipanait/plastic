export { AccessError, type AccessErrorCode } from '@plastic/domain'

export type ApplicationErrorCode =
  | 'EMAIL_ALREADY_EXISTS'
  | 'MEMBER_NOT_FOUND'
  | 'VERSION_CONFLICT'
  | 'ACCESS_NOT_ALLOWED'
  | 'FORBIDDEN'

export class ApplicationError extends Error {
  readonly code: ApplicationErrorCode

  constructor(code: ApplicationErrorCode) {
    super(code)
    this.name = 'ApplicationError'
    this.code = code
  }
}
