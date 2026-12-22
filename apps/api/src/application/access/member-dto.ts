import type { Locale, Member, MemberStatus, Role } from '@plastic/domain'

export interface MemberDto {
  id: string
  email: string
  fullName: string
  role: Role
  status: MemberStatus
  hasSignedIn: boolean
  locale: Locale | null
  version: number
}

export function toDto(member: Member): MemberDto {
  const { id, email, fullName, role, status, authUserId, locale, version } = member.state
  return { id, email: email.value, fullName, role, status, hasSignedIn: authUserId !== null, locale, version }
}

/** Поля, которые администратор меняет и которые попадают в журнал. */
export function toAudit(member: Member): object {
  const { fullName, role, status } = member.state
  return { full_name: fullName, role, status }
}
