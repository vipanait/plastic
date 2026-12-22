import { AccessError } from './errors.ts'

/** Свою роль и блокировку менять нельзя. */
export function ensureNotSelf(actorId: string, targetId: string): void {
  if (actorId === targetId) throw new AccessError('CANNOT_CHANGE_SELF')
}

/** Без активного администратора людьми некому управлять. */
export function ensureAdminRemains(activeAdminIds: readonly string[], leavingId: string): void {
  if (activeAdminIds.includes(leavingId) && activeAdminIds.length === 1) throw new AccessError('LAST_ADMIN')
}
