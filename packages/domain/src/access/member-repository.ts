import type { Member } from './member.ts'
import type { Locale } from './role.ts'

export interface MemberRepository {
  findById(id: string, options?: { lock: boolean }): Promise<Member | null>
  findByAuthUserId(authUserId: string): Promise<Member | null>
  findByNormalizedEmail(normalized: string, options?: { lock: boolean }): Promise<Member | null>
  /** Блокирует строки до конца транзакции, всегда в порядке id, чтобы не было взаимных блокировок. */
  lockActiveAdmins(): Promise<Member[]>
  /** По имени, затем по id. */
  list(): Promise<Member[]>
  add(member: Member): Promise<'added' | 'email_taken'>
  /** Сохраняет имя, роль и статус, увеличивает версию на 1. */
  save(member: Member, expectedVersion: number): Promise<'saved' | 'version_conflict'>
  /** Версию не меняет: вход человека не должен мешать правке администратора. */
  saveLink(member: Member): Promise<void>
  /** Версию не меняет. */
  setLocale(id: string, locale: Locale): Promise<void>
}
