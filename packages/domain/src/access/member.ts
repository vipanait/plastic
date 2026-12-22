import type { Email } from './email.ts'
import { AccessError } from './errors.ts'
import type { Locale, MemberStatus, Role } from './role.ts'

const MAX_NAME_LENGTH = 120

export interface MemberState {
  id: string
  email: Email
  fullName: string
  role: Role
  status: MemberStatus
  authUserId: string | null
  locale: Locale | null
  version: number
  createdBy: string | null
}

export class Member {
  #state: MemberState

  private constructor(state: MemberState) {
    this.#state = state
  }

  static create(params: Pick<MemberState, 'id' | 'email' | 'fullName' | 'role' | 'createdBy'>): Member {
    return new Member({
      ...params,
      fullName: parseName(params.fullName),
      status: 'active',
      authUserId: null,
      locale: null,
      version: 1,
    })
  }

  static restore(state: MemberState): Member {
    return new Member({ ...state })
  }

  get state(): Readonly<MemberState> {
    return this.#state
  }

  changeRole(role: Role): void {
    this.#state = { ...this.#state, role }
  }

  rename(fullName: string): void {
    this.#state = { ...this.#state, fullName: parseName(fullName) }
  }

  block(): void {
    this.#state = { ...this.#state, status: 'blocked' }
  }

  unblock(): void {
    this.#state = { ...this.#state, status: 'active' }
  }

  linkAccount(authUserId: string): void {
    const current = this.#state.authUserId
    if (current !== null && current !== authUserId) throw new AccessError('ALREADY_LINKED')
    this.#state = { ...this.#state, authUserId }
  }
}

export function parseName(raw: string): string {
  const name = raw.trim()
  if (name === '' || name.length > MAX_NAME_LENGTH) throw new AccessError('INVALID_NAME')
  return name
}
