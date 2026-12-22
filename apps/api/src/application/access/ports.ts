import type { MemberRepository } from '@plastic/domain'

export type Actor = { kind: 'member'; id: string } | { kind: 'system' }
export type AuditAction = 'member.added' | 'member.updated' | 'member.linked'

export interface AuditLog {
  record(entry: { actor: Actor; action: AuditAction; entityId: string; before: object | null; after: object }): Promise<void>
}

/** Всё внутри work сохраняется целиком или не сохраняется совсем. */
export interface UnitOfWork {
  run<T>(work: (tx: { members: MemberRepository; audit: AuditLog }) => Promise<T>): Promise<T>
}

export interface IdentityProvider {
  /** Email, который подтвердил Google, или null. */
  getGoogleIdentity(accessToken: string): Promise<{ authUserId: string; email: string } | null>
}

export interface TokenVerifier {
  /** Id пользователя Supabase из действительного токена, иначе null. */
  verify(accessToken: string): Promise<string | null>
}
