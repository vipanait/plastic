export type AccessErrorCode = 'INVALID_EMAIL' | 'INVALID_NAME' | 'CANNOT_CHANGE_SELF' | 'LAST_ADMIN' | 'ALREADY_LINKED'

export class AccessError extends Error {
  readonly code: AccessErrorCode

  constructor(code: AccessErrorCode) {
    super(code)
    this.name = 'AccessError'
    this.code = code
  }
}
